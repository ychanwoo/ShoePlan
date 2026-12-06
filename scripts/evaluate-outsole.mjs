import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import sharp from "sharp";
import ts from "typescript";
import { compareRotation, rotateOutsolePhoto, summarizeSwappedSlots } from "./outsole-orientation.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);

function loadModule(name, cache, baseline) {
  if (cache.has(name)) return cache.get(name);
  const file = `src/lib/${name}.ts`;
  const source = baseline
    ? execFileSync("git", ["show", `${baseline}:${file}`], { cwd: repo, encoding: "utf8" })
    : readFileSync(resolve(repo, file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (specifier) =>
    specifier.startsWith("@/lib/") ? loadModule(specifier.slice(6), cache, baseline) : require(specifier));
  cache.set(name, exports);
  return exports;
}

const wearClasses = ["inside", "insufficient", "neutral", "outside"];
const classes = [...wearClasses, "unknown"];

function loadDataset(file, split) {
  const entries = JSON.parse(readFileSync(file, "utf8"));
  const splits = new Map();
  for (const entry of entries) {
    if (!entry.path || !entry.group || !["tuning", "test"].includes(entry.split) ||
        ![...classes, "valid"].includes(entry.expected)) throw Error("Invalid dataset entry");
    if (splits.has(entry.group) && splits.get(entry.group) !== entry.split) {
      throw Error(`Shoe pair occurs in multiple splits: ${entry.group}`);
    }
    splits.set(entry.group, entry.split);
  }
  return entries.filter((entry) => entry.split === split).map((entry) => ({
    name: entry.path,
    expected: entry.expected,
    image: readFileSync(resolve(dirname(file), entry.path)),
  }));
}

function loadYoloDataset(directory, selectedSplit, crops) {
  const yaml = readFileSync(resolve(directory, "data.yaml"), "utf8");
  const names = /^names:\s*\[([^\]]+)\]\s*$/m.exec(yaml)?.[1]
    .split(",").map((value) => value.trim().replace(/^['"]|['"]$/g, ""));
  if (names?.join() !== wearClasses.join()) throw Error("Unexpected ShoePlan YOLO label order");
  const groupPattern = /^((inside|insufficient|neutral|outside)\d+)_([LR])_/;
  const files = (split) => readdirSync(resolve(directory, split, "images")).sort()
    .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
    .map((file) => {
      const group = groupPattern.exec(file);
      if (!group) throw Error(`Cannot identify shoe pair for ${file}`);
      return { file, group: group[1], category: group[2], side: group[3] };
    });
  const originalSplit = selectedSplit === "tuning" ? "valid" : "test";
  const selected = files(originalSplit);
  const excludedGroups = new Set(files("train").map((row) => row.group));
  if (originalSplit === "test") {
    for (const { group } of files("valid")) excludedGroups.add(group);
  }

  return selected.flatMap(({ file, group, category, side }) => {
    if (excludedGroups.has(group)) return [];
    const labelsPath = resolve(directory, originalSplit, "labels", file.replace(/\.[^.]+$/, ".txt"));
    const labels = new Set(readFileSync(labelsPath, "utf8").trim().split(/\r?\n/)
      .filter(Boolean).map((line) => wearClasses[Number(line.split(/\s+/)[0])]));
    if (!labels.size || labels.has(undefined)) throw Error(`Missing or invalid labels for ${file}`);
    const expected = labels.size === 1 ? [...labels][0] : "unknown";
    const path = crops
      ? resolve(crops, category, `${group}_${side}.png`)
      : resolve(directory, originalSplit, "images", file);
    if (crops && !existsSync(path)) {
      console.error(`Skipping a missing source crop in ${originalSplit}`);
      return [];
    }
    return [{ name: `${group}_${side}`, group, side, expected, image: readFileSync(path) }];
  });
}

async function smokeDataset() {
  const entries = [];
  for (const [name, width, height, background] of [
    ["blank-white", 550, 850, "#fff"], ["blank-black", 550, 850, "#000"],
    ["blank-gray", 550, 850, "#808080"], ["square-black", 768, 768, "#000"],
    ["small-black", 256, 360, "#000"],
  ]) {
    entries.push({ name, expected: "unknown", image: await sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer() });
  }
  for (const name of ["nike-pegasus", "asics-kayano", "hoka-clifton", "nb-sc-trainer", "puma-velocity"]) {
    entries.push({ name, expected: "unknown", image: readFileSync(resolve(repo, `public/preview-images/${name}.webp`)) });
  }
  return entries;
}

async function truncatedPhotos(entries, edgeCrops) {
  const source = entries.filter((entry) => wearClasses.includes(entry.expected)).filter((_, index) => index % 3 === 0);
  return (await Promise.all(source.map(async (entry) => {
    const { data, info } = await sharp(entry.image).autoOrient().removeAlpha()
      .raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = info;
    const options = edgeCrops ? [[0.8, false], [0.8, true]] : [[0.53, false]];
    return Promise.all(options.map(async ([fraction, fromEnd]) => {
      const horizontal = width >= height;
      const cropWidth = horizontal ? Math.max(1, Math.round(width * fraction)) : width;
      const cropHeight = horizontal ? height : Math.max(1, Math.round(height * fraction));
      const image = await sharp(data, { raw: { width, height, channels } }).extract({
        left: fromEnd ? width - cropWidth : 0,
        top: fromEnd ? height - cropHeight : 0,
        width: cropWidth,
        height: cropHeight,
      }).png().toBuffer();
      return {
        name: `${entry.name} (${fromEnd ? "end" : "start"} ${fraction} crop)`,
        expected: "unknown", image, invalidCase: edgeCrops ? "edgeCrop" : "truncated",
      };
    }));
  }))).flat();
}

// Replay the previous single-scale decision using the current run's full-size output.
function previousSingleScale(output, bounds) {
  const classesByScore = new Map();
  let best = 0;
  for (let offset = 0; offset < output.length; offset += 6) {
    const score = output[offset + 4];
    const name = wearClasses[output[offset + 5]];
    classesByScore.set(name, Math.max(classesByScore.get(name) ?? 0, score));
    if (score > output[best + 4]) best = offset;
  }
  const [x1, y1, x2, y2, confidence, classId] = Array.from(output).slice(best, best + 6);
  const topClass = wearClasses[classId];
  const width = x2 - x1;
  const height = y2 - y1;
  let rejectedBy = null;
  if (confidence < 0.50) rejectedBy = "score";
  else if (Math.min(width, height) < 76.8 || Math.max(width, height) < 268.8) rejectedBy = "size";
  else if (x1 < bounds.left + 4 || y1 < bounds.top + 4 ||
    x2 > bounds.left + bounds.width - 4 || y2 > bounds.top + bounds.height - 4) rejectedBy = "frame";
  else if ([...classesByScore].some(([name, score]) => name !== topClass && confidence - score < 0.1)) rejectedBy = "ambiguity";

  return rejectedBy ? { className: "unknown", confidence: null, topClass, rejectedBy }
    : { className: topClass, confidence: Number(confidence.toFixed(3)), topClass, rejectedBy };
}

function summarizeInvalidCases(rows, key) {
  const cases = new Map();
  for (const row of rows) {
    if (row.expected !== "unknown") continue;
    const name = row.invalidCase ?? "other";
    const counts = cases.get(name) ?? { count: 0, total: 0 };
    counts.total++;
    if (wearClasses.includes(row[key].className)) counts.count++;
    cases.set(name, counts);
  }
  return Object.fromEntries(cases);
}

function summarize(entries, key) {
  const count = (test) => entries.filter(test).length;
  const invalid = count((row) => row.expected === "unknown");
  const valid = entries.length - invalid;
  const labeled = entries.filter((row) => classes.includes(row.expected));
  const matrix = Object.fromEntries(classes.map((expected) => [expected, Object.fromEntries(
    [...classes, "error"].map((predicted) => [predicted, labeled.filter((row) => row.expected === expected && row[key].className === predicted).length]),
  )]));
  const accepted = (row) => wearClasses.includes(row[key].className);
  const ratio = (numerator, denominator) => denominator ? numerator / denominator : null;
  return {
    invalidAccepted: { count: count((row) => row.expected === "unknown" && accepted(row)), total: invalid },
    validWithResult: { count: count((row) => row.expected !== "unknown" && accepted(row)), total: valid },
    validRetakes: { count: count((row) => row.expected !== "unknown" && row[key].className === "unknown"), total: valid },
    correctLabeled: {
      count: count((row) => wearClasses.includes(row.expected) && row.expected === row[key].className),
      total: count((row) => wearClasses.includes(row.expected)),
    },
    insideOutsideMixups: { insideAsOutside: matrix.inside.outside, outsideAsInside: matrix.outside.inside },
    errors: count((row) => row[key].className === "error"),
    confusionMatrix: matrix,
    perClass: Object.fromEntries(wearClasses.map((name) => [name, {
      precision: ratio(matrix[name][name], classes.reduce((sum, key) => sum + matrix[key][name], 0)),
      recall: ratio(matrix[name][name], Object.values(matrix[name]).reduce((sum, value) => sum + value, 0)),
    }])),
  };
}

const { values } = parseArgs({
  options: {
    dataset: { type: "string" }, yolo: { type: "string" }, crops: { type: "string" },
    split: { type: "string", default: "test" }, baseline: { type: "string", default: "766184e" },
    "model-server": { type: "string" }, "include-truncated": { type: "boolean" }, "include-edge-crops": { type: "boolean" },
    orientation: { type: "boolean" },
  },
});
if (!["tuning", "test"].includes(values.split) || (values.dataset && values.yolo) ||
    (values.crops && !values.yolo)) throw Error("Choose one dataset and a tuning or test split");
if (values.orientation && !values.yolo) throw Error("--orientation requires a ShoePlan YOLO export with left/right filenames");
const dataset = values.dataset ? loadDataset(values.dataset, values.split)
  : values.yolo ? loadYoloDataset(values.yolo, values.split, values.crops) : await smokeDataset();
if (values["include-truncated"]) dataset.push(...await truncatedPhotos(dataset, false));
if (values["include-edge-crops"]) dataset.push(...await truncatedPhotos(dataset, true));
process.chdir(repo);
const old = loadModule("outsoleModel", new Map(), values.baseline).analyzeOutsoleImage;
const cache = new Map();
const { prepareOutsoleImage, prepareSmallerOutsoleView } = loadModule("outsoleInput", cache);
const { detectOutsole } = loadModule("outsoleModel", cache);
const { analyzePreparedOutsole, classifyOutsoleViews } = loadModule("outsoleDecision", cache);
const rows = [];
const modelServer = values["model-server"] && new URL(values["model-server"]);
if (modelServer && !["127.0.0.1", "localhost", "[::1]"].includes(modelServer.hostname)) {
  throw Error("Evaluation images may only be sent to a local model server");
}
const modelToken = process.env.OUTSOLE_INFERENCE_TOKEN;
if (modelServer && !modelToken) throw Error("Set OUTSOLE_INFERENCE_TOKEN for local model evaluation");
const modelHeaders = { Authorization: `Bearer ${modelToken}` };
async function evaluateRemoteView(view) {
  const response = await fetch(new URL("/predict/rgb-v1", modelServer), {
    body: view.pixels, method: "POST", headers: { ...modelHeaders, "Content-Type": "application/octet-stream" },
    redirect: "error", signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw Error(`Model server returned HTTP ${response.status}`);
  return response.json();
}

let beforeRemoteDisagreements = 0;
let remoteDisagreements = 0;
let remoteInferenceCount = 0;
for (const { name, group, side, expected, image, invalidCase } of dataset) {
  const before = await old(image).catch(() => ({ className: "error", confidence: null }));
  const prepared = await prepareOutsoleImage(image);
  let singleScale = { className: "unknown", confidence: null, topClass: null, rejectedBy: "photo-quality" };
  const after = prepared ? await analyzePreparedOutsole(prepared, async (view) => {
    const output = await detectOutsole(view.pixels);
    if (view === prepared) singleScale = previousSingleScale(output, view.bounds);
    return output;
  }) : { className: "unknown", confidence: null };
  const row = { name, expected, before, singleScale, after };
  if (values.orientation) {
    const rotated = await prepareOutsoleImage(await rotateOutsolePhoto(image));
    row.rotated = rotated
      ? await analyzePreparedOutsole(rotated, (view) => detectOutsole(view.pixels))
      : { className: "unknown", confidence: null };
    if (group && wearClasses.includes(expected)) Object.assign(row, { group, side });
    if (invalidCase) row.invalidCase = invalidCase;
  }
  if (modelServer) {
    const form = new FormData();
    form.set("image", new Blob([image], { type: "image/jpeg" }), "outsole.jpg");
    const legacy = await fetch(new URL("/predict", modelServer), {
      body: form, method: "POST", headers: modelHeaders, redirect: "error", signal: AbortSignal.timeout(30_000),
    });
    row.beforeFastApi = legacy.ok ? await legacy.json() : { className: "error", confidence: null };
    if (row.beforeFastApi.className !== before.className) beforeRemoteDisagreements++;

    // The app executes the photo checks once before dispatching to either runtime.
    row.fastApi = after;
    if (prepared) {
      // The legacy single-view API shares the same one-request limit as the batch API.
      const smaller = await prepareSmallerOutsoleView(prepared);
      const fullOutput = await evaluateRemoteView(prepared);
      const smallerOutput = await evaluateRemoteView(smaller);
      row.fastApi = classifyOutsoleViews(prepared, smaller, fullOutput, smallerOutput);
      remoteInferenceCount++;
    }
    if (row.fastApi.className !== after.className) remoteDisagreements++;
  }
  rows.push(row);
}
if (!rows.length) throw Error("No test photos");
const modelSha256 = () => createHash("sha256")
  .update(readFileSync(process.env.SHOEPLAN_ONNX_MODEL_PATH ?? resolve(repo, "models", "best.onnx")))
  .digest("hex");
console.log(JSON.stringify({
  rows, before: summarize(rows, "before"), singleScale: summarize(rows, "singleScale"), after: summarize(rows, "after"),
  ...(values.orientation && { orientation: {
    modelSha256: modelSha256(),
    split: values.split,
    representation: values.crops ? "sourceCrops" : "yoloExport",
    invalidAcceptanceByCase: {
      original: summarizeInvalidCases(rows, "after"),
      rotated: summarizeInvalidCases(rows, "rotated"),
    },
    rotated: summarize(rows, "rotated"),
    rotationComparison: compareRotation(rows),
    swappedSlots: summarizeSwappedSlots(rows),
  } }),
  ...(modelServer && { beforeFastApi: summarize(rows, "beforeFastApi"), fastApi: summarize(rows, "fastApi"), beforeRemoteDisagreements, remoteDisagreements, remoteInferenceCount }),
}, null, 2));
if (remoteDisagreements) process.exitCode = 1;
