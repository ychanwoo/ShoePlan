import type { FootAnalysisResult } from "@/lib/outsoleAnalysis";
import { OUTSOLE_EDGE_HEIGHT, OUTSOLE_EDGE_WIDTH, OUTSOLE_INPUT_SIZE, prepareSmallerOutsoleView, type PreparedOutsoleImage } from "@/lib/outsoleInput";

const CLASSES = ["inside", "insufficient", "neutral", "outside"] as const;
const ROW_WIDTH = 6;
export const OUTSOLE_OUTPUT_SIZE = 300 * ROW_WIDTH;

const MINIMUM_SCORE = 0.30;
const MINIMUM_CLASS_MARGIN = 0.1;
const MINIMUM_END_SPILL = 0.003;
const MINIMUM_CLIPPING_VIEW_OVERLAP = 0.7;

type Box = { left: number; top: number; right: number; bottom: number };
type WearDetection = {
  className: (typeof CLASSES)[number];
  score: number;
  aspectRatio: number;
  hasMargin: boolean;
  box: Box;
  maxSpill: number;
  endsInFrame: boolean;
  endSpill: number;
};
const unknown: FootAnalysisResult = { className: "unknown", confidence: null };

function scoreOutsoleView(
  output: ArrayLike<number>,
  bounds: PreparedOutsoleImage["bounds"],
): WearDetection | null {
  if (output.length !== OUTSOLE_OUTPUT_SIZE) throw new Error("Unexpected outsole model output length");

  const classScores = new Array<number>(CLASSES.length).fill(0);
  let bestOffset = 0;
  for (let offset = 0; offset < output.length; offset += ROW_WIDTH) {
    const [x1, y1, x2, y2, score, classId] = [
      output[offset], output[offset + 1], output[offset + 2],
      output[offset + 3], output[offset + 4], output[offset + 5],
    ];
    if (![x1, y1, x2, y2, score, classId].every(Number.isFinite) ||
        score < 0 || score > 1 || !Number.isInteger(classId) || !CLASSES[classId]) {
      throw new Error("Invalid outsole model detection");
    }
    classScores[classId] = Math.max(classScores[classId], score);
    if (score > output[bestOffset + 4]) bestOffset = offset;
  }

  const score = output[bestOffset + 4];
  const classId = output[bestOffset + 5];
  if (score < MINIMUM_SCORE ||
      classScores.some((other, index) => index !== classId && score - other < MINIMUM_CLASS_MARGIN)) return null;

  const x1 = output[bestOffset];
  const y1 = output[bestOffset + 1];
  const x2 = output[bestOffset + 2];
  const y2 = output[bestOffset + 3];
  const shortEdge = Math.min(x2 - x1, y2 - y1);
  const longEdge = Math.max(x2 - x1, y2 - y1);
  if (shortEdge < OUTSOLE_INPUT_SIZE * 0.10 || longEdge < OUTSOLE_INPUT_SIZE * 0.35) return null;

  const left = x1 - bounds.left;
  const top = y1 - bounds.top;
  const right = x2 - bounds.left;
  const bottom = y2 - bounds.top;
  const margin = Math.min(left, top, bounds.width - right, bounds.height - bottom);
  const vertical = y2 - y1 >= x2 - x1;
  const endSpill = vertical ? Math.max(-top, bottom - bounds.height, 0) / bounds.height
    : Math.max(-left, right - bounds.width, 0) / bounds.width;
  return {
    className: CLASSES[classId],
    score,
    aspectRatio: longEdge / shortEdge,
    hasMargin: margin >= 4,
    box: { left: left / bounds.width, top: top / bounds.height, right: right / bounds.width, bottom: bottom / bounds.height },
    maxSpill: Math.max(0, -margin) / Math.max(bounds.width, bounds.height),
    endsInFrame: endSpill === 0,
    endSpill,
  };
}

function area(box: Box) {
  return Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);
}

function intersection(a: Box, b: Box) {
  return area({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
}

function hasClippedOutsoleEnd(full: WearDetection | null, scaled: WearDetection | null): boolean {
  if (!full || !scaled || full.className !== scaled.className ||
      Math.max(full.endSpill, scaled.endSpill) < MINIMUM_END_SPILL) {
    return false;
  }
  // Both boxes are in photo coordinates. A well-framed prediction at one
  // scale cannot override a clipped end on the same outsole at the other.
  // Allow slight box drift along the long axis when switching scales.
  const overlap = intersection(full.box, scaled.box);
  const union = area(full.box) + area(scaled.box) - overlap;
  return union > 0 && overlap >= MINIMUM_CLIPPING_VIEW_OVERLAP * union;
}

function hasOutsolePixelsAtEdge(image: PreparedOutsoleImage, full: WearDetection, scaled: WearDetection) {
  if (!image.edgePixels || full.className !== scaled.className || !full.endsInFrame || !scaled.endsInFrame) return false;
  const pixels = image.edgePixels;
  const overlap = intersection(full.box, scaled.box);
  const union = area(full.box) + area(scaled.box) - overlap;
  if (overlap < MINIMUM_CLIPPING_VIEW_OVERLAP * union) return false;

  const box = (full.score >= scaled.score ? full : scaled).box;
  const { width, height } = image.bounds;
  const vertical = (box.bottom - box.top) * height >= (box.right - box.left) * width;
  const across = vertical ? OUTSOLE_EDGE_WIDTH : OUTSOLE_EDGE_HEIGHT;
  const length = vertical ? OUTSOLE_EDGE_HEIGHT : OUTSOLE_EDGE_WIDTH;
  const left = (vertical ? box.left : box.top) * across;
  const right = (vertical ? box.right : box.bottom) * across;
  const span = right - left;
  if (left - span * 0.1 < 0 || right + span * 0.1 >= across) return false;

  const depth = Math.max(2, Math.round(length * 0.02));
  function crossesEdge(atEnd: boolean) {
    // One scale may leave a slightly larger gap for the same sole.
    const distance = (view: WearDetection) => atEnd
      ? 1 - (vertical ? view.box.bottom : view.box.right)
      : vertical ? view.box.top : view.box.left;
    if (Math.min(distance(full), distance(scaled)) > 0.015) return false;

    const index = (acrossPixel: number, offset: number) => {
      const x = Math.min(across - 1, Math.round(acrossPixel));
      const y = atEnd ? length - 1 - offset : offset;
      return (vertical ? y * OUTSOLE_EDGE_WIDTH + x : x * OUTSOLE_EDGE_WIDTH + y) * 3;
    };
    const difference = (a: number, b: number) => Math.hypot(
      pixels[a] - pixels[b], pixels[a + 1] - pixels[b + 1], pixels[a + 2] - pixels[b + 2],
    );
    const flankLeft = index(left - span * 0.1, 0);
    const flankRight = index(right + span * 0.1, 0);
    // A flat white margin can be artificial padding from an earlier resize.
    // Its contrast cannot establish that the outsole reaches the camera frame.
    const hasWhiteBand = (x: number) => [0, depth, Math.floor(length / 2)].every((offset) => {
      const i = index(x, offset);
      return Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) >= 248;
    });
    if (hasWhiteBand(left - span * 0.1) || hasWhiteBand(right + span * 0.1)) return false;

    let continuations = 0;
    // A broad, contrasting strip that continues to the last row suggests a cut.
    for (let sample = 0; sample < 15; sample++) {
      const acrossPixel = left + span * (0.08 + sample * 0.84 / 14);
      const edge = index(acrossPixel, 0);
      if (difference(edge, index(acrossPixel, depth)) < 22 &&
          difference(edge, flankLeft) > 22 && difference(edge, flankRight) > 22) continuations++;
    }
    return continuations >= 8;
  }

  return crossesEdge(false) || crossesEdge(true);
}

function supportsCloseUpNoWear(detection: WearDetection | null): detection is WearDetection {
  return detection !== null && detection.className === "insufficient" &&
    detection.aspectRatio >= 1.9 && detection.endsInFrame && detection.maxSpill <= 0.02 &&
    intersection(detection.box, { left: 0, top: 0, right: 1, bottom: 1 }) >= 0.96 * area(detection.box);
}

export async function analyzePreparedOutsole(
  image: PreparedOutsoleImage,
  detect: (view: PreparedOutsoleImage) => Promise<ArrayLike<number>>,
): Promise<FootAnalysisResult> {
  const smaller = await prepareSmallerOutsoleView(image);
  const [full, scaled] = await Promise.all([detect(image), detect(smaller)]);
  return classifyOutsoleViews(image, smaller, full, scaled);
}

export function classifyOutsoleViews(
  image: PreparedOutsoleImage,
  smaller: PreparedOutsoleImage,
  fullOutput: ArrayLike<number>,
  scaledOutput: ArrayLike<number>,
): FootAnalysisResult {
  const full = scoreOutsoleView(fullOutput, image.bounds);
  const scaled = scoreOutsoleView(scaledOutput, smaller.bounds);
  if (hasClippedOutsoleEnd(full, scaled) ||
      (full && scaled && hasOutsolePixelsAtEdge(image, full, scaled))) return unknown;

  const candidates = [full, scaled].filter((view): view is WearDetection => view !== null && view.hasMargin)
    .sort((a, b) => b.score - a.score);

  const [best, contender] = candidates.filter((view) => view.aspectRatio >= 1.9);
  if (best && (!contender || best.className === contender.className ||
      best.score - contender.score >= MINIMUM_CLASS_MARGIN)) {
    return { className: best.className, confidence: Number(best.score.toFixed(3)) };
  }

  // A wider detection needs support from both scales, each entirely inside the photo.
  const [first, second] = candidates.filter((view) => view.aspectRatio >= 1.35 && view.score >= 0.4);
  if (first && second && first.className === second.className && first.score >= 0.5) {
    return { className: first.className, confidence: Number(first.score.toFixed(3)) };
  }
  // Tight framing can push the model box a few pixels past a visible sole.
  // Allow a small side overhang only. The toe and heel must fit at both scales.
  if (supportsCloseUpNoWear(full) && supportsCloseUpNoWear(scaled)) {
    const overlap = intersection(full.box, scaled.box);
    const union = area(full.box) + area(scaled.box) - overlap;
    const score = Math.max(full.score, scaled.score);
    if (score >= 0.6 && overlap >= 0.85 * union) {
      return { className: "insufficient", confidence: Number(score.toFixed(3)) };
    }
  }
  return unknown;
}
