import sharp from "sharp";
import { rotateOutsolePhoto } from "./outsole-orientation.mjs";

const UNKNOWN = "uncertain";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function distance(pixels, index, color) {
  return Math.max(...color.map((value, channel) => Math.abs(value - pixels[index + channel])));
}

function largestComponent(mask, width, height) {
  let largest = [];
  for (let index = 0; index < mask.length; index++) {
    if (!mask[index]) continue;
    const queue = [index];
    mask[index] = 0;
    for (const point of queue) {
      const x = point % width;
      const y = Math.floor(point / width);
      for (const neighbor of [
        x > 0 ? point - 1 : -1, x + 1 < width ? point + 1 : -1,
        y > 0 ? point - width : -1, y + 1 < height ? point + width : -1,
      ]) {
        if (!mask[neighbor]) continue;
        mask[neighbor] = 0;
        queue.push(neighbor);
      }
    }
    if (queue.length > largest.length) largest = queue;
  }
  return largest;
}

function widthProfile(points, width, height) {
  const rows = Array.from({ length: height }, () => ({ left: width, right: -1, count: 0 }));
  for (const point of points) {
    const x = point % width;
    const row = rows[Math.floor(point / width)];
    row.left = Math.min(row.left, x);
    row.right = Math.max(row.right, x);
    row.count++;
  }

  const first = rows.findIndex((row) => row.count > 0);
  const last = rows.findLastIndex((row) => row.count > 0);
  const length = last - first + 1;
  const left = Math.min(...rows.map((row) => row.left));
  const right = Math.max(...rows.map((row) => row.right));
  const span = right - left + 1;
  // A foreground mask that touches an edge may describe a clipped sole.
  if (first < 2 || last >= height - 2 || left < 2 || right >= width - 2 ||
      length < height * 0.55 || length < span * 1.4 || points.length < length * span * 0.42) return null;

  const average = (low, high) => {
    const band = rows.slice(first + Math.floor(length * low), first + Math.ceil(length * high));
    return band.reduce((sum, row) => sum + Math.max(0, row.right - row.left + 1), 0) / band.length;
  };
  return { top: average(0.12, 0.35), waist: average(0.40, 0.60), bottom: average(0.65, 0.88) };
}

export async function detectOutsoleOrientation(image) {
  let raster;
  try {
    raster = await sharp(image, { limitInputPixels: 32_000_000, failOn: "warning" })
      .autoOrient().flatten({ background: "white" }).toColourspace("srgb")
      .resize(112, 112, { fit: "inside", withoutEnlargement: true })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  } catch {
    return UNKNOWN;
  }
  const { data, info: { width, height, channels } } = raster;
  if (channels !== 3 || width < 20 || height < 48 || height < width * 1.18) return UNKNOWN;
  const border = [];
  for (let x = 0; x < width; x++) border.push(x * 3, ((height - 1) * width + x) * 3);
  for (let y = 1; y < height - 1; y++) border.push(y * width * 3, (y * width + width - 1) * 3);
  const color = [0, 1, 2].map((channel) => median(border.map((index) => data[index + channel])));
  const variation = border.map((index) => distance(data, index, color)).sort((a, b) => a - b);
  if (variation[Math.floor(variation.length * 0.85)] > 28) return UNKNOWN;

  const decisions = [36, 52].map((threshold) => {
    const mask = Uint8Array.from({ length: width * height }, (_, index) =>
      Number(distance(data, index * 3, color) >= threshold));
    const profile = widthProfile(largestComponent(mask, width, height), width, height);
    if (!profile) return UNKNOWN;
    const { top, waist, bottom } = profile;
    const wide = Math.max(top, bottom);
    if (Math.min(top, bottom) < 5 || Math.abs(top - bottom) < wide * 0.20 ||
        waist > wide * 0.88) return UNKNOWN;
    return top > bottom ? "toeUp" : "toeDown";
  });

  return decisions[0] === decisions[1] ? decisions[0] : UNKNOWN;
}

export async function correctOutsoleOrientation(image) {
  return await detectOutsoleOrientation(image) === "toeDown" ? rotateOutsolePhoto(image) : image;
}
