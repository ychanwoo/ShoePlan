import path from "node:path";
import * as ort from "onnxruntime-node";
import { OUTSOLE_INPUT_SIZE } from "@/lib/outsoleInput";
import { OUTSOLE_OUTPUT_SIZE } from "@/lib/outsoleDecision";

let sessionPromise: Promise<ort.InferenceSession> | null = null;

function loadSession() {
  if (!sessionPromise) {
    const modelPath = process.env.SHOEPLAN_ONNX_MODEL_PATH ?? path.join(process.cwd(), "models", "best.onnx");
    sessionPromise = ort.InferenceSession.create(modelPath).catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

export async function detectOutsole(pixels: Buffer): Promise<Float32Array> {
  const pixelCount = OUTSOLE_INPUT_SIZE * OUTSOLE_INPUT_SIZE;
  const input = new Float32Array(pixelCount * 3);
  for (let i = 0; i < pixelCount; i++) {
    input[i] = pixels[i * 3] / 255;
    input[pixelCount + i] = pixels[i * 3 + 1] / 255;
    input[pixelCount * 2 + i] = pixels[i * 3 + 2] / 255;
  }

  const session = await loadSession();
  const { output0 } = await session.run({
    images: new ort.Tensor("float32", input, [1, 3, OUTSOLE_INPUT_SIZE, OUTSOLE_INPUT_SIZE]),
  });
  if (!(output0?.data instanceof Float32Array) || output0.dims.join() !== "1,300,6" ||
      output0.data.length !== OUTSOLE_OUTPUT_SIZE) {
    throw new Error("Unexpected outsole model output shape");
  }
  return output0.data;
}
