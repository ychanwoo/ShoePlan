import sharp from "sharp";

export const OUTSOLE_INPUT_SIZE = 768;
export const OUTSOLE_EDGE_WIDTH = 90;
export const OUTSOLE_EDGE_HEIGHT = 144;
export const OUTSOLE_INPUT_BYTES = OUTSOLE_INPUT_SIZE * OUTSOLE_INPUT_SIZE * 3;

export interface PreparedOutsoleImage {
  pixels: Buffer;
  bounds: { left: number; top: number; width: number; height: number };
  contentType: string;
  edgePixels?: Buffer;
}

const imageTypes: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function prepareOutsoleImage(buffer: Buffer): Promise<PreparedOutsoleImage | null> {
  try {
    const source = sharp(buffer, { limitInputPixels: 32_000_000, failOn: "warning" });
    const metadata = await source.metadata();
    const { width, height } = metadata.autoOrient;
    const contentType = metadata.format && imageTypes[metadata.format];
    if (!contentType || !width || !height || Math.min(width, height) < 128 || (metadata.pages ?? 1) > 1) {
      return null;
    }

    const scale = OUTSOLE_INPUT_SIZE / Math.max(width, height);
    const resizedWidth = Math.max(1, Math.round(width * scale));
    const resizedHeight = Math.max(1, Math.round(height * scale));
    const left = Math.floor((OUTSOLE_INPUT_SIZE - resizedWidth) / 2);
    const top = Math.floor((OUTSOLE_INPUT_SIZE - resizedHeight) / 2);

    const { data, info } = await source.autoOrient().toColourspace("srgb")
      .flatten({ background: "#ffffff" })
      .resize(resizedWidth, resizedHeight, { fit: "fill" })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 3) return null;

    // Measure contrast inside the photo, excluding model padding.
    let sum = 0;
    let squaredSum = 0;
    let count = 0;
    for (let offset = 0; offset < data.length; offset += 12) {
      const luminance = 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2];
      sum += luminance;
      squaredSum += luminance * luminance;
      count++;
    }
    const mean = sum / count;
    if (mean < 12 || mean > 248 || squaredSum / count - mean * mean < 64) return null;

    const pixels = Buffer.alloc(OUTSOLE_INPUT_BYTES, 255);
    const rowBytes = resizedWidth * 3;
    for (let row = 0; row < resizedHeight; row++) {
      data.copy(pixels, ((top + row) * OUTSOLE_INPUT_SIZE + left) * 3, row * rowBytes, (row + 1) * rowBytes);
    }

    const edgePixels = await sharp(data, {
      raw: { width: resizedWidth, height: resizedHeight, channels: 3 },
    }).resize(OUTSOLE_EDGE_WIDTH, OUTSOLE_EDGE_HEIGHT, { fit: "fill" }).raw().toBuffer();
    return { pixels, bounds: { left, top, width: resizedWidth, height: resizedHeight }, contentType, edgePixels };
  } catch {
    return null;
  }
}

export async function prepareSmallerOutsoleView(image: PreparedOutsoleImage): Promise<PreparedOutsoleImage> {
  // Run the same photo at a second scale while keeping padding outside the photo bounds.
  const scale = 0.85;
  const width = Math.max(1, Math.round(image.bounds.width * scale));
  const height = Math.max(1, Math.round(image.bounds.height * scale));
  const left = Math.floor((OUTSOLE_INPUT_SIZE - width) / 2);
  const top = Math.floor((OUTSOLE_INPUT_SIZE - height) / 2);
  const pixels = await sharp(image.pixels, {
    raw: { width: OUTSOLE_INPUT_SIZE, height: OUTSOLE_INPUT_SIZE, channels: 3 },
  })
    .extract(image.bounds)
    .resize(width, height, { fit: "fill" })
    .extend({
      left,
      top,
      right: OUTSOLE_INPUT_SIZE - width - left,
      bottom: OUTSOLE_INPUT_SIZE - height - top,
      background: "#ffffff",
    })
    .raw().toBuffer();
  return { pixels, bounds: { left, top, width, height }, contentType: image.contentType };
}
