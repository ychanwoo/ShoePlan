import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { NextResponse } from "next/server";
import { newOutsolePaths, OUTSOLE_BUCKET, outsoleSupabase } from "@/lib/outsoleStorage";
import { OUTSOLE_BUSY_MESSAGE, OUTSOLE_TIMEOUT_MESSAGE, type OutsoleSide } from "@/lib/outsoleAnalysis";
import { analyzePreparedOutsole, classifyOutsoleViews, OUTSOLE_OUTPUT_SIZE } from "@/lib/outsoleDecision";
import { prepareOutsoleImage, prepareSmallerOutsoleView, type PreparedOutsoleImage } from "@/lib/outsoleInput";

export const runtime = "nodejs";
export const maxDuration = 150;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MODEL_API_URL = process.env.OUTSOLE_MODEL_API_URL;
const INFERENCE_TOKEN = process.env.OUTSOLE_INFERENCE_TOKEN;
const SIDES = ["left", "right"] as const satisfies readonly OutsoleSide[];

const MODEL_TIMEOUT_MS = 135_000;
const gzipViews = promisify(gzip);

class ModelServiceError extends Error {
  constructor(readonly status: number) {
    super("Outsole model request failed");
  }
}

async function requestModelBatch(url: string, body: Buffer) {
  const started = Date.now();
  let status: number | null = null;
  let outcome = "error";
  try {
    if (!INFERENCE_TOKEN) {
      outcome = "misconfigured";
      throw new ModelServiceError(502);
    }
    const response = await fetch(url, {
      body: new Uint8Array(body),
      headers: { "Content-Type": "application/gzip", Authorization: `Bearer ${INFERENCE_TOKEN}` },
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    });
    status = response.status;
    if (!response.ok) {
      if (status === 503 && response.headers.has("Retry-After")) {
        outcome = "busy";
        throw new ModelServiceError(503);
      }
      if (status === 504) {
        outcome = "timeout";
        throw new ModelServiceError(504);
      }
      if (status === 401 || status === 403) outcome = "unauthorized";
      throw new ModelServiceError(502);
    }

    const output: unknown = await response.json();
    if (!Array.isArray(output) || output.length !== SIDES.length * 2 ||
        output.some((view) => !Array.isArray(view) || view.length !== OUTSOLE_OUTPUT_SIZE)) {
      throw new ModelServiceError(502);
    }
    outcome = "success";
    return output;
  } catch (error) {
    if (error instanceof ModelServiceError) throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      outcome = "timeout";
      throw new ModelServiceError(504);
    }
    throw new ModelServiceError(502);
  } finally {
    console.info(JSON.stringify({
      event: "outsole_model_request",
      upstream_status: status,
      outcome,
      duration_ms: Date.now() - started,
    }));
  }
}

async function analyzePair(left: PreparedOutsoleImage, right: PreparedOutsoleImage) {
  if (!MODEL_API_URL) {
    const { detectOutsole } = await import("@/lib/outsoleModel");
    const detect = (view: PreparedOutsoleImage) => detectOutsole(view.pixels);
    return Promise.all([analyzePreparedOutsole(left, detect), analyzePreparedOutsole(right, detect)]);
  }

  const [leftSmaller, rightSmaller] = await Promise.all([
    prepareSmallerOutsoleView(left),
    prepareSmallerOutsoleView(right),
  ]);
  const views = [left, leftSmaller, right, rightSmaller];
  const body = await gzipViews(Buffer.concat(views.map((view) => view.pixels)), { level: 1 });
  // One response covers both photos. Leave time after the model deadline to send a reply or save the result.
  const output = await requestModelBatch(`${MODEL_API_URL.replace(/\/$/, "")}/predict/rgb-batch-v1`, body);
  return [
    classifyOutsoleViews(left, leftSmaller, output[0], output[1]),
    classifyOutsoleViews(right, rightSmaller, output[2], output[3]),
  ];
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

    const [left, right] = await analyzePair(leftPrepared, rightPrepared);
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
      console.error("Outsole image upload failed");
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
      console.error("Outsole analysis upsert failed");
      return NextResponse.json(
        { error: "분석 결과 저장에 실패했습니다." },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true }, { headers: privateResponseHeaders });
  } catch (error) {
    if (error instanceof ModelServiceError && error.status === 504) {
      return NextResponse.json(
        { error: OUTSOLE_TIMEOUT_MESSAGE },
        { status: 504, headers: privateResponseHeaders },
      );
    }
    if (error instanceof ModelServiceError && error.status === 503) {
      return NextResponse.json(
        { error: OUTSOLE_BUSY_MESSAGE },
        { status: 503, headers: { ...privateResponseHeaders, "Retry-After": "5" } },
      );
    }
    if (!(error instanceof ModelServiceError)) console.error("Outsole analysis failed");
    return NextResponse.json(
      { error: "분석을 완료하지 못했습니다. 잠시 후 다시 시도해주세요." },
      { status: 500 },
    );
  }
}
