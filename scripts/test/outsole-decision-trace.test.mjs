import assert from "node:assert/strict";
import { test } from "node:test";
import { traceOutsoleLocalization, traceOutsolePair, traceOutsoleView } from "../outsole/outsole-decision-trace.mjs";

const bounds = { left: 90, top: 0, width: 320, height: 768 };
const decision = {
  MINIMUM_SCORE: 0.30,
  MINIMUM_CLASS_MARGIN: 0.1,
  scoreOutsoleView: () => null,
};
const unknown = { className: "unknown" };

test("exposes the strongest candidate per class and identifies a low-score gate", () => {
  const raw = [100, 60, 399, 700, 0.02, 0, 100, 60, 399, 700, 0.018, 0, 100, 60, 408, 700, 0.19, 3];
  const trace = traceOutsoleView(raw, bounds, decision);
  assert.deepEqual(trace.ranked.map(({ name, score }) => [name, score]), [
    ["outside", 0.19], ["inside", 0.02], ["insufficient", 0], ["neutral", 0],
  ]);
  assert.equal(trace.frameMargin, 2);
  assert.equal(trace.gate, "score");
});

test("separates photo rejection from conflicting eligible views and geometry rejection", () => {
  const full = { scoredView: { className: "inside", score: 0.55, hasMargin: true, aspectRatio: 2 } };
  const smaller = { scoredView: { className: "outside", score: 0.51, hasMargin: true, aspectRatio: 2 } };
  assert.deepEqual(traceOutsolePair(undefined, undefined, unknown, decision), { stage: "photo-quality" });
  assert.deepEqual(traceOutsolePair(full, smaller, unknown, decision), { stage: "between-view-class-conflict" });
  smaller.scoredView.hasMargin = false;
  assert.deepEqual(traceOutsolePair(full, smaller, unknown, decision), { stage: "no-qualifying-view-or-consensus" });
  assert.deepEqual(traceOutsolePair(full, smaller, { className: "inside" }, decision), { stage: "classified" });
});

test("keeps an unscored detection box in photo coordinates without hiding spill", () => {
  const trace = traceOutsoleView(
    [0, 10, 300, 590, 0.19, 3],
    { left: 52, top: 12, width: 400, height: 576 },
    decision,
  );
  assert.equal(trace.gate, "score");
  assert.equal(trace.scoredView, null);
  assert.ok(trace.photoBox.top < 0);
  assert.ok(trace.photoBox.bottom > 1);
});

test("only evaluates the pixel-edge check with two scored detections", () => {
  const photo = {};
  const detection = { className: "insufficient" };
  const guards = {
    hasClippedOutsoleEnd: (full, smaller) => full === detection && smaller === detection,
    hasOutsolePixelsAtEdge: (input, full, smaller) => input === photo && full === detection && smaller === detection,
    supportsCloseUpNoWear: (view) => view === detection,
  };
  const scored = { scoredView: detection };
  assert.equal(traceOutsoleLocalization(null, scored, scored, guards), null);
  assert.deepEqual(traceOutsoleLocalization(photo, scored, { scoredView: null }, guards), {
    spillsAtEnd: false, reachesPixelEdge: null, closeUpGeometry: [true, false],
  });
  assert.deepEqual(traceOutsoleLocalization(photo, scored, scored, guards), {
    spillsAtEnd: true, reachesPixelEdge: true, closeUpGeometry: [true, true],
  });
});
