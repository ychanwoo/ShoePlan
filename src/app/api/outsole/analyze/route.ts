import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { NextResponse } from "next/server";
import { newOutsolePaths, OUTSOLE_BUCKET, outsoleSupabase } from "@/lib/outsoleStorage";
import {
  FootAnalysisResult,
  OutsoleClass,
} from "@/lib/outsoleAnalysis";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MODEL_API_URL = process.env.OUTSOLE_MODEL_API_URL;
const OUTSOLE_CLASSES = new Set<OutsoleClass>([
  "inside",
  "insufficient",
  "neutral",
  "outside",
  "unknown",
]);

async function analyzeWithModelServer(
  imageBuffer: Buffer,
  image: File,
): Promise<FootAnalysisResult> {
  if (!MODEL_API_URL) {
    const { analyzeOutsoleImage } = await import("@/lib/outsoleModel");
    return analyzeOutsoleImage(imageBuffer);
  }

  const formData = new FormData();
  const arrayBuffer = imageBuffer.buffer.slice(
    imageBuffer.byteOffset,
    imageBuffer.byteOffset + imageBuffer.byteLength,
  ) as ArrayBuffer;
  formData.append(
    "image",
    new Blob([arrayBuffer], { type: image.type || "image/jpeg" }),
    image.name || "outsole.jpg",
  );

  const response = await fetch(`${MODEL_API_URL.replace(/\/$/, "")}/predict`, {
    body: formData,
    method: "POST",
    signal: AbortSignal.timeout(55000),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    throw new Error(
      data.detail ??
        data.error ??
        `Outsole model server failed with status ${response.status}`,
    );
  }

  if (
    !data ||
    typeof data.className !== "string" ||
    !("confidence" in data)
  ) {
    throw new Error("Outsole model server returned an invalid response.");
  }

  const className = OUTSOLE_CLASSES.has(data.className)
    ? data.className
    : "unknown";

  return {
    className,
    confidence:
      typeof data.confidence === "number" ? data.confidence : null,
  };
}

export async function POST(req: Request) {
  try {
    const oauthId = (await getWebSession())?.oauthId;

    if (!oauthId) {
      return NextResponse.json(
        { error: "로그인이 필요합니다." },
        { status: 401 },
      );
    }

    const formData = await req.formData();
    const leftImage = formData.get("leftImage");
    const rightImage = formData.get("rightImage");

    if (!(leftImage instanceof File) || !(rightImage instanceof File)) {
      return NextResponse.json(
        { error: "왼쪽과 오른쪽 아웃솔 이미지를 모두 업로드해주세요." },
        { status: 400 },
      );
    }

    if (leftImage.size > MAX_IMAGE_BYTES || rightImage.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "각 이미지는 10MB 이하로 업로드해주세요." },
        { status: 400 },
      );
    }

    const leftImageBuffer = Buffer.from(await leftImage.arrayBuffer());
    const rightImageBuffer = Buffer.from(await rightImage.arrayBuffer());
    const [left, right] = await Promise.all([
      analyzeWithModelServer(leftImageBuffer, leftImage),
      analyzeWithModelServer(rightImageBuffer, rightImage),
    ]);
    const updatedAt = new Date().toISOString();
    const paths = newOutsolePaths(oauthId, leftImage.type, rightImage.type);
    const bucket = outsoleSupabase.storage.from(OUTSOLE_BUCKET);
    const [leftUpload, rightUpload] = await Promise.all([
      bucket.upload(paths.left, leftImageBuffer, {
        contentType: leftImage.type || "image/jpeg",
        cacheControl: "0",
      }),
      bucket.upload(paths.right, rightImageBuffer, {
        contentType: rightImage.type || "image/jpeg",
        cacheControl: "0",
      }),
    ]);

    if (leftUpload.error || rightUpload.error) {
      console.error("Outsole image upload error:", {
        left: leftUpload.error,
        right: rightUpload.error,
      });
      return NextResponse.json(
        { error: "이미지 저장에 실패했습니다." },
        { status: 500 },
      );
    }

    const { error: upsertError } = await outsoleSupabase
      .from("outsole_analysis")
      .upsert(
        {
          oauth_id: oauthId,
          left_image_url: paths.left,
          right_image_url: paths.right,
          left_class: left.className,
          left_confidence: left.confidence,
          right_class: right.className,
          right_confidence: right.confidence,
          updated_at: updatedAt,
        },
        { onConflict: "oauth_id" },
      );

    if (upsertError) {
      console.error("Outsole analysis upsert error:", upsertError);
      return NextResponse.json(
        { error: "분석 결과 저장에 실패했습니다." },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true }, { headers: privateResponseHeaders });
  } catch (error) {
    console.error("Outsole analyze error:", error);
    return NextResponse.json(
      { error: "분석을 완료하지 못했습니다. 잠시 후 다시 시도해주세요." },
      { status: 500 },
    );
  }
}
