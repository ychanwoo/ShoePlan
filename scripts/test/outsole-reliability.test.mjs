import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import sharp from "sharp";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(name, dependencies = {}) {
  const source = readFileSync(new URL(`../../src/lib/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const exports = {};
  new Function("require", "exports", outputText)((name) => dependencies[name] ?? require(name), exports);
  return exports;
}

const input = load("outsoleInput");
const { analyzePreparedOutsole, OUTSOLE_OUTPUT_SIZE } = load("outsoleDecision", { "@/lib/outsoleInput": input });
const bounds = { left: 100, top: 0, width: 568, height: 768 };
const best = [225, 65, 531, 711, 0.92, 3];
const output = (...rows) => {
  const values = new Float32Array(OUTSOLE_OUTPUT_SIZE);
  rows.forEach((row, index) => values.set(row, index * 6));
  return values;
};

test("photo preparation rejects corrupt files, small images, and blank photos before model inference", async () => {
  const blank = await sharp({ create: { width: 550, height: 850, channels: 3, background: "#000" } }).jpeg().toBuffer();
  const tiny = await sharp({ create: { width: 64, height: 260, channels: 3, background: "#888" } }).png().toBuffer();
  for (const photo of [Buffer.from("not an image"), tiny, blank]) {
    assert.equal(await input.prepareOutsoleImage(photo), null);
  }
});

test("canonical preparation provides oriented RGB pixels and excludes padding from photo bounds", async () => {
  const image = await sharp({ create: { width: 300, height: 600, channels: 3, background: "#fff" } })
    .composite([{ input: { create: { width: 150, height: 600, channels: 3, background: "#000" } }, left: 0, top: 0 }])
    .jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const prepared = await input.prepareOutsoleImage(image);
  assert.equal(prepared.contentType, "image/jpeg");
  assert.equal(prepared.pixels.length, 768 * 768 * 3);
  assert.deepEqual(prepared.bounds, { left: 0, top: 192, width: 768, height: 384 });
  assert.deepEqual([...prepared.pixels.subarray(0, 3)], [255, 255, 255]);
});

const image = {
  bounds,
  pixels: Buffer.alloc(768 * 768 * 3, 255),
  contentType: "image/jpeg",
};

async function analyzeViews(full, scaled = output()) {
  return analyzePreparedOutsole(image, async (view) => view === image ? full : scaled);
}

test("decision accepts a well-framed, elongated detection at either tested scale", async () => {
  assert.deepEqual(await analyzeViews(output(best, [225, 65, 530, 711, 0.87, 3])),
    { className: "outside", confidence: 0.92 });
  assert.deepEqual(await analyzeViews(output([225, 65, 531, 711, 0.29, 0]),
    output([235, 100, 500, 665, 0.42, 1])), { className: "insufficient", confidence: 0.42 });
});

test("decision requests a retake for weak, clipped, wide, or conflicting detections", async () => {
  const cases = [
    output(),
    output([225, 65, 531, 711, 0.29, 3]),
    output([100, 65, 400, 711, 0.92, 3]),
    output([190, 65, 540, 711, 0.92, 3]),
    output([225, 65, 255, 711, 0.92, 3]),
    output(best, [225, 65, 531, 711, 0.86, 0]),
  ];
  for (const candidate of cases) {
    assert.deepEqual(await analyzeViews(candidate), { className: "unknown", confidence: null });
  }
});

test("similar scores on disagreeing views request a retake", async () => {
  assert.deepEqual(await analyzeViews(output(best), output([230, 101, 490, 660, 0.88, 0])),
    { className: "unknown", confidence: null });
  assert.deepEqual(await analyzeViews(output(best), output([230, 101, 490, 660, 0.68, 0])),
    { className: "outside", confidence: 0.92 });
});

test("wider detections require agreement at both scales", async () => {
  const wider = output([170, 65, 560, 711, 0.66, 0]);
  const widerAtSecondScale = [200, 100, 520, 660, 0.55, 0];
  assert.deepEqual(await analyzeViews(wider), { className: "unknown", confidence: null });
  assert.deepEqual(await analyzeViews(wider, output(widerAtSecondScale)),
    { className: "inside", confidence: 0.66 });
  assert.deepEqual(await analyzeViews(wider, output([...widerAtSecondScale.slice(0, 5), 3])),
    { className: "unknown", confidence: null });
});

test("a scaled detection cannot use padding to hide a photo cut", async () => {
  assert.deepEqual(await analyzeViews(output(), output([230, 45, 490, 660, 0.93, 3])),
    { className: "unknown", confidence: null });
});

test("a tightly framed no-wear prediction is recovered when both scales locate the same sole", async () => {
  const full = output([99, 65, 430, 711, 0.66, 1]);
  const scaled = output([140, 112, 422, 662, 0.86, 1]);
  assert.deepEqual(await analyzeViews(full, scaled), { className: "insufficient", confidence: 0.86 });
  assert.deepEqual(await analyzeViews(full), { className: "unknown", confidence: null });
});

test("close-up recovery rejects clipping, disagreement, and boxes locating different areas", async () => {
  const full = output([99, 65, 430, 711, 0.66, 1]);
  for (const scaled of [
    output([140, 54, 422, 680, 0.86, 1]),
    output([115, 112, 397, 662, 0.86, 1]),
    output([140, 112, 422, 662, 0.86, 3]),
    output([330, 56, 610, 665, 0.86, 1]),
    output([140, 112, 422, 662, 0.53, 1], [140, 112, 422, 662, 0.50, 3]),
  ]) {
    assert.deepEqual(await analyzeViews(full, scaled), { className: "unknown", confidence: null });
  }
});

test("invalid model payloads are service errors rather than retake decisions", async () => {
  await assert.rejects(analyzeViews([0]), /output length/);
  await assert.rejects(analyzeViews(output([225, 65, 531, 711, NaN, 3])), /Invalid/);
  await assert.rejects(analyzeViews(output([225, 65, 531, 711, 0.92, 4])), /Invalid/);
});

test("a second-scale box inside the photo cannot override a clipped end on the same outsole", async () => {
  const clippedTop = output([225, -5, 530, 711, 0.8, 3]);
  const visibleScale = output([230, 90, 527, 674, 0.7, 3]);
  assert.deepEqual(await analyzeViews(output(), visibleScale), { className: "outside", confidence: 0.7 });
  assert.deepEqual(await analyzeViews(clippedTop, visibleScale), { className: "unknown", confidence: null });

  const clippedBottom = output([225, 65, 530, 775, 0.8, 3]);
  assert.deepEqual(await analyzeViews(clippedBottom, visibleScale), { className: "unknown", confidence: null });
});

test("tiny long-end drift does not cause an otherwise usable photo to be rejected", async () => {
  const roundedBox = output([225, -1, 530, 711, 0.8, 3]);
  const complete = output([230, 90, 527, 674, 0.7, 3]);
  assert.deepEqual(await analyzeViews(roundedBox, complete), { className: "outside", confidence: 0.7 });
});

test("side overhang and a different outsole cannot veto a complete detection", async () => {
  const inFrame = output([160, 100, 373, 666, 0.7, 3]);
  const sideOverhang = output([97, 60, 367, 712, 0.8, 3]);
  const anotherSole = output([401, -5, 660, 711, 0.8, 3]);
  assert.deepEqual(await analyzeViews(sideOverhang, inFrame), { className: "outside", confidence: 0.7 });
  assert.deepEqual(await analyzeViews(anotherSole, inFrame), { className: "outside", confidence: 0.7 });
});

test("clipping is checked at the long ends of a horizontal outsole", async () => {
  const horizontal = {
    ...image,
    bounds: { left: 0, top: 100, width: 768, height: 568 },
  };
  const complete = output([90, 231, 674, 480, 0.7, 3]);
  const clipped = output([-8, 222, 711, 490, 0.8, 3]);
  assert.deepEqual(await analyzePreparedOutsole(horizontal, async (view) =>
    view === horizontal ? clipped : complete), { className: "unknown", confidence: null });
});

function boundaryPixels({ crosses, horizontal = false }) {
  const pixels = Buffer.alloc(input.OUTSOLE_EDGE_WIDTH * input.OUTSOLE_EDGE_HEIGHT * 3, 225);
  for (let y = 0; y < input.OUTSOLE_EDGE_HEIGHT; y++) {
    for (let x = 0; x < input.OUTSOLE_EDGE_WIDTH; x++) {
      const axis = horizontal ? x : y;
      const across = horizontal ? y : x;
      const [left, right] = horizontal ? [36, 106] : [24, 68];
      if (across >= left && across <= right && axis < 50 && (crosses || axis >= 3)) {
        pixels.fill(70, (y * input.OUTSOLE_EDGE_WIDTH + x) * 3, (y * input.OUTSOLE_EDGE_WIDTH + x) * 3 + 3);
      }
    }
  }
  return pixels;
}

test("in-frame boxes can still show a well-supported cut at the photo boundary", async () => {
  const source = { ...image, edgePixels: boundaryPixels({ crosses: true }) };
  const full = output([242, 8, 518, 716, 0.84, 3]);
  const smaller = output([250, 66, 511, 672, 0.83, 3]);
  assert.deepEqual(await analyzeViews(full, smaller), { className: "outside", confidence: 0.84 });
  assert.deepEqual(await analyzePreparedOutsole(source, async (view) => view === source ? full : smaller),
    { className: "unknown", confidence: null });
});

test("a complete outsole near the edge retains its wear result", async () => {
  const source = { ...image, edgePixels: boundaryPixels({ crosses: false }) };
  const full = output([242, 8, 518, 716, 0.84, 3]);
  const smaller = output([250, 66, 511, 672, 0.83, 3]);
  assert.deepEqual(await analyzePreparedOutsole(source, async (view) => view === source ? full : smaller),
    { className: "outside", confidence: 0.84 });
});

test("the pixel boundary check also follows a horizontal outsole's long axis", async () => {
  const source = {
    ...image,
    edgePixels: boundaryPixels({ crosses: true, horizontal: true }),
    bounds: { left: 0, top: 100, width: 768, height: 568 },
  };
  const full = output([8, 250, 715, 518, 0.84, 3]);
  const smaller = output([66, 255, 670, 513, 0.83, 3]);
  assert.deepEqual(await analyzePreparedOutsole(source, async (view) => view === source ? full : smaller),
    { className: "unknown", confidence: null });
});

test("white padding is not sufficient contrast to request a retake", async () => {
  const edgePixels = boundaryPixels({ crosses: true });
  for (let i = 0; i < edgePixels.length; i++) {
    if (edgePixels[i] === 225) edgePixels[i] = 255;
  }
  const source = { ...image, edgePixels };
  const full = output([242, 8, 518, 716, 0.84, 3]);
  const smaller = output([250, 66, 511, 672, 0.83, 3]);
  assert.deepEqual(await analyzePreparedOutsole(source, async (view) => view === source ? full : smaller),
    { className: "outside", confidence: 0.84 });
});
