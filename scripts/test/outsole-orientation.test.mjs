import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { compareRotation, rotateOutsolePhoto, summarizeSwappedSlots } from "../outsole/outsole-orientation.mjs";

test("180-degree rotation preserves dimensions after EXIF orientation and reverses the visible pixels", async () => {
  const photo = await sharp(Buffer.from([20, 50, 90, 130, 180, 230]), {
    raw: { width: 2, height: 3, channels: 1 },
  }).png().withMetadata({ orientation: 6 }).toBuffer();
  const oriented = await sharp(photo).autoOrient().raw().toBuffer({ resolveWithObject: true });
  const rotated = await sharp(await rotateOutsolePhoto(photo)).raw().toBuffer({ resolveWithObject: true });

  assert.deepEqual([rotated.info.width, rotated.info.height], [3, 2]);
  const channels = oriented.info.channels;
  for (let index = 0; index < 6; index++) {
    assert.deepEqual(rotated.data.subarray(index * channels, (index + 1) * channels),
      oriented.data.subarray((5 - index) * channels, (6 - index) * channels));
  }
});

const result = (className) => ({ className });
const rotationRow = (expected, original, rotated) => ({ expected, after: result(original), rotated: result(rotated) });

test("rotation comparison counts improvements, regressions, and invalid-photo transitions separately", () => {
  assert.deepEqual(compareRotation([
    rotationRow("inside", "inside", "inside"),
    rotationRow("inside", "inside", "outside"),
    rotationRow("insufficient", "unknown", "insufficient"),
    rotationRow("unknown", "unknown", "outside"),
  ]), {
    correctBoth: 1,
    corrected: 1,
    regressed: 1,
    transitions: { "inside -> outside": 1, "unknown -> insufficient": 1, "unknown -> outside": 1 },
  });
});

const slot = (group, side, expected, prediction = expected) => ({ group, side, expected, after: result(prediction) });

test("swapped slots keep photo outcomes, measure physical-side attribution, and exclude incomplete or repeated pairs", () => {
  assert.deepEqual(summarizeSwappedSlots([
    slot("different", "L", "inside"), slot("different", "R", "outside"),
    slot("same", "L", "neutral"), slot("same", "R", "neutral"),
    slot("one-retake", "L", "insufficient"), slot("one-retake", "R", "insufficient", "unknown"),
    slot("two-retakes", "L", "inside", "unknown"), slot("two-retakes", "R", "inside", "unknown"),
    slot("incomplete", "L", "inside"),
    slot("repeated", "L", "outside"), slot("repeated", "L", "outside"), slot("repeated", "R", "outside"),
    { expected: "unknown", after: result("unknown") },
  ]), {
    completePairs: 4,
    missingSideGroups: 1,
    repeatedSideGroups: 1,
    differentLabelPairs: 1,
    pairsWithTwoResults: 2,
    pairsNeedingOneRetake: 1,
    pairsNeedingTwoRetakes: 1,
    slotAccuracy: { original: 4, swapped: 2, total: 4 },
  });
});
