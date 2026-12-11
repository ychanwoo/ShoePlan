import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import * as ort from "onnxruntime-node";

const { values } = parseArgs({
  options: {
    baseline: { type: "string" }, candidate: { type: "string" },
    yolo: { type: "string" }, crops: { type: "string" },
    extra: { type: "string" }, output: { type: "string" },
  },
});
if (!["baseline", "candidate", "yolo", "crops", "output"].every((key) => values[key])) {
  throw Error("Specify --baseline, --candidate, --yolo, --crops, and --output");
}

async function verifyContract(modelPath) {
  const session = await ort.InferenceSession.create(modelPath);
  try {
    const photo = new ort.Tensor("float32", new Float32Array(3 * 768 * 768), [1, 3, 768, 768]);
    const { output0 } = await session.run({ images: photo });
    if (output0?.type !== "float32" || output0.dims.join() !== "1,300,6" ||
        !output0.data.every((value, index) => Number.isFinite(value) &&
          (index % 6 !== 5 || (Number.isInteger(value) && value >= 0 && value <= 3)))) {
      throw Error("Unexpected output0 layout or class IDs");
    }
  } finally {
    await session.release();
  }
}

function median(values) {
  const sorted = values.filter((value) => value !== null).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const directory = resolve(values.output);
const evaluator = fileURLToPath(new URL("./evaluate-outsole.mjs", import.meta.url));
const models = { baseline: resolve(values.baseline), candidate: resolve(values.candidate) };
for (const model of Object.values(models)) await verifyContract(model);
mkdirSync(directory);

const datasets = {
  crops: ["--yolo", resolve(values.yolo), "--crops", resolve(values.crops), "--include-truncated", "--include-edge-crops"],
  yolo: ["--yolo", resolve(values.yolo)],
  smoke: [],
  ...(values.extra && { extra: ["--dataset", resolve(values.extra)] }),
};
const summary = {};
for (const [dataset, args] of Object.entries(datasets)) {
  const reports = {};
  for (const [name, model] of Object.entries(models)) {
    const stdout = execFileSync(process.execPath, [evaluator, "--benchmark-weights", ...args], {
      encoding: "utf8", env: { ...process.env, SHOEPLAN_ONNX_MODEL_PATH: model },
    });
    writeFileSync(resolve(directory, `${dataset}-${name}.json`), stdout);
    reports[name] = JSON.parse(stdout);
  }
  const { baseline, candidate } = reports;
  if (baseline.rows.length !== candidate.rows.length ||
      baseline.rows.some((row, index) => row.name !== candidate.rows[index].name ||
        row.expected !== candidate.rows[index].expected)) throw Error("Compared inputs are different");
  const summarize = (report) => ({
    ...report.after,
    modelSha256: report.weightsBenchmark.modelSha256,
    invalidAcceptanceByCase: report.weightsBenchmark.invalidAcceptanceByCase,
    measuredPairs: report.weightsBenchmark.pairMs.filter((value) => value !== null).length,
    medianPairMs: median(report.weightsBenchmark.pairMs),
  });
  summary[dataset] = {
    baseline: summarize(baseline),
    candidate: summarize(candidate),
    newlyAcceptedInvalid: baseline.rows.filter((row, index) => row.expected === "unknown" &&
      row.after.className === "unknown" && candidate.rows[index].after.className !== "unknown").length,
  };
  console.error(`Finished matched comparison for ${dataset}`);
}
writeFileSync(resolve(directory, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
