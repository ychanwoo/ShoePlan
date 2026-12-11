import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { correctOutsoleOrientation, detectOutsoleOrientation } from "../outsole/outsole-conditional-orientation.mjs";
import { rotateOutsolePhoto } from "../outsole/outsole-orientation.mjs";

async function photo(path) {
  const svg = Buffer.from(`<svg width="80" height="142" xmlns="http://www.w3.org/2000/svg">
    <rect width="80" height="142" fill="white"/>
    <path d="${path}" fill="#383838"/>
  </svg>`);
  return sharp(svg).png().toBuffer();
}

const sole = "M40,8 C62,8 69,21 67,43 C65,56 51,65 51,80 L54,108 C55,124 48,132 40,132 C28,132 23,124 24,109 L28,82 C29,65 16,56 14,42 C11,20 22,8 40,8 Z";

test("keeps a clear upright silhouette and flips the same silhouette only when upside down", async () => {
  const upright = await photo(sole);
  const upsideDown = await rotateOutsolePhoto(upright);
  assert.equal(await detectOutsoleOrientation(upright), "toeUp");
  assert.equal(await detectOutsoleOrientation(upsideDown), "toeDown");
  assert.equal(await correctOutsoleOrientation(upright), upright);
  const corrected = await correctOutsoleOrientation(upsideDown);
  assert.deepEqual(await sharp(corrected).raw().toBuffer(), await sharp(upright).raw().toBuffer());
});

test("leaves a clipped or symmetric silhouette, a sideways photo, and invalid bytes untouched", async () => {
  const upright = await photo(sole);
  const clipped = await sharp(upright).extract({ left: 0, top: 20, width: 80, height: 122 }).png().toBuffer();
  const sideways = await sharp(upright).rotate(90).png().toBuffer();
  const symmetric = await photo("M40 8 C68 8 68 132 40 132 C12 132 12 8 40 8 Z");
  for (const image of [clipped, sideways, symmetric, Buffer.from("not an image")]) {
    assert.equal(await detectOutsoleOrientation(image), "uncertain");
    assert.equal(await correctOutsoleOrientation(image), image);
  }
});
