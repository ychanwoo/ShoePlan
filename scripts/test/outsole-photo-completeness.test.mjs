import assert from "node:assert/strict";
import { test } from "node:test";
import { compareOutsoleCompleteness, inspectOutsoleEnds } from "../outsole/outsole-photo-completeness.mjs";

const grid = { width: 90, height: 144 };
const box = { left: 0.25, right: 0.75, top: 0.01, bottom: 0.98 };

function pixels(firstRow, lastRow) {
  const image = Buffer.alloc(grid.width * grid.height * 3, 65);
  for (let y = firstRow; y <= lastRow; y++) {
    for (let x = 21; x <= 69; x++) {
      const offset = (y * grid.width + x) * 3;
      image.fill(145, offset, offset + 3);
    }
  }
  return image;
}

const evidence = (image, bounds = box) => inspectOutsoleEnds(image, grid.width, grid.height, bounds, true);

test("separates positive end clearance, tread cut by the frame, and missing evidence", () => {
  assert.deepEqual(evidence(pixels(4, 139)).map((end) => end.state), ["clear", "clear"]);
  assert.deepEqual(evidence(pixels(0, 139)).map((end) => end.state), ["touching", "clear"]);
  assert.deepEqual(evidence(pixels(4, 143)).map((end) => end.state), ["clear", "touching"]);
  assert.deepEqual(evidence(pixels(40, 100)).map((end) => end.state), ["uncertain", "uncertain"]);
  assert.equal(evidence(pixels(4, 139), { ...box, left: 0 }), null);
});

test("the inset profile allows tight framing with bounded flank changes", () => {
  const closeUp = { ...box, left: 0, right: 1 };
  assert.equal(evidence(pixels(4, 139), closeUp), null);
  assert.ok(inspectOutsoleEnds(pixels(4, 139), grid.width, grid.height, closeUp, true, true));
  assert.equal(inspectOutsoleEnds(pixels(4, 139), grid.width, grid.height,
    { ...closeUp, left: -0.2, right: 1.2 }, true, true), null);
});

test("detects an end cut on a horizontal sole", () => {
  const portrait = pixels(4, 143);
  const landscape = Buffer.alloc(portrait.length);
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const source = (y * grid.width + x) * 3;
      portrait.copy(landscape, (x * grid.height + y) * 3, source, source + 3);
    }
  }
  const horizontalBox = { left: box.top, right: box.bottom, top: box.left, bottom: box.right };
  assert.deepEqual(inspectOutsoleEnds(landscape, grid.height, grid.width, horizontalBox, false)
    .map((end) => end.state), ["clear", "touching"]);
});

const trace = { scoredView: { box, className: "insufficient", score: 0.8, aspectRatio: 2.4, maxSpill: 0 } };
const unknown = { className: "unknown", confidence: null };
const known = { className: "insufficient", confidence: 0.8 };
const localization = { spillsAtEnd: false, reachesPixelEdge: null };

function run(image, traces = [trace], result = unknown, guards = localization) {
  return compareOutsoleCompleteness({
    edgePixels: image, bounds: { width: 270, height: 768 },
  }, traces, result, grid, guards);
}

test("allows recovery with one strong view and two clear ends while retaining clipping and disagreement safeguards", () => {
  assert.deepEqual(run(pixels(4, 139)).recovery, known);
  assert.deepEqual(run(pixels(0, 139)).recovery, unknown);
  assert.deepEqual(run(pixels(4, 139), [trace], unknown, { ...localization, spillsAtEnd: true }).recovery, unknown);
  const conflicting = { scoredView: { ...trace.scoredView, className: "outside", score: 0.55 } };
  assert.deepEqual(run(pixels(4, 139), [trace, conflicting]).recovery, unknown);
});

test("reports the independent edge veto separately without changing the recovery-only result", () => {
  const result = run(pixels(0, 139), [trace], known);
  assert.deepEqual(result.recovery, known);
  assert.deepEqual(result.combined, unknown);
  assert.equal(result.reason, "edge-veto");
});
