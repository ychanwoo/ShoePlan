import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { NextResponse } from "next/server";
import { newOutsolePaths, OUTSOLE_BUCKET, outsoleSupabase } from "@/lib/outsoleStorage";
import type { OutsoleSide } from "@/lib/outsoleAnalysis";
import { analyzePreparedOutsole, OUTSOLE_OUTPUT_SIZE } from "@/lib/outsoleDecision";
import { prepareOutsoleImage, type PreparedOutsoleImage } from "@/lib/outsoleInput";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MODEL_API_URL = process.env.OUTSOLE_MODEL_API_URL;
const SIDES = ["left", "right"] as const satisfies readonly OutsoleSide[];

async function detectWithModel(image: PreparedOutsoleImage): Promise<ArrayLike<number>> {
  if (!MODEL_API_URL) {
    const { detectOutsole } = await import("@/lib/outsoleModel");
    return detectOutsole(image.pixels);
  }

  const response = await fetch(`${MODEL_API_URL.replace(/\/$/, "")}/predict/rgb-v1`, {
    body: new Uint8Array(image.pixels),
    headers: { "Content-Type": "application/octet-stream" },
    method: "POST",
    signal: AbortSignal.timeout(50000),
  });
  if (!response.ok) throw new Error(`Outsole model server returned HTTP ${response.status}`);

  const output: unknown = await response.json();
  if (!Array.isArray(output) || output.length !== OUTSOLE_OUTPUT_SIZE) {
    throw new Error("Outsole model server returned an invalid output shape");
  }
  return output;
}

function requestRetake(sides: readonly OutsoleSide[]) {
  return NextResponse.json({ retakeSides: sides }, { status: 422, headers: privateResponseHeaders });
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
    const [leftPrepared, rightPrepared] = await Promise.all([
      prepareOutsoleImage(leftImageBuffer),
      prepareOutsoleImage(rightImageBuffer),
    ]);
    if (!leftPrepared || !rightPrepared) {
      return requestRetake(SIDES.filter((side) => side === "left" ? !leftPrepared : !rightPrepared));
    }

    const [left, right] = await Promise.all([
      analyzePreparedOutsole(leftPrepared, detectWithModel),
      analyzePreparedOutsole(rightPrepared, detectWithModel),
    ]);
    if (left.className === "unknown" || right.className === "unknown") {
      return requestRetake(SIDES.filter((side) => (side === "left" ? left : right).className === "unknown"));
    }

    const updatedAt = new Date().toISOString();
    const paths = newOutsolePaths(oauthId, leftPrepared.contentType, rightPrepared.contentType);
    const bucket = outsoleSupabase.storage.from(OUTSOLE_BUCKET);
    const [leftUpload, rightUpload] = await Promise.all([
      bucket.upload(paths.left, leftImageBuffer, {
        contentType: leftPrepared.contentType,
        cacheControl: "0",
      }),
      bucket.upload(paths.right, rightImageBuffer, {
        contentType: rightPrepared.contentType,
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
