const SAMPLE_COUNT = 15;
const REQUIRED_VOTES = 8;
const CONTRAST_LIMIT = 22;
const unknown = { className: "unknown", confidence: null };

// Inspect the original photo's downsampled RGB grid. The box supplies a strip
// across the outsole, but neither a wear label nor the box's endpoint decides
// whether the pixels show a background gap.
export function inspectOutsoleEnds(pixels, width, height, box, vertical, inset = false) {
  const across = vertical ? width : height;
  const length = vertical ? height : width;
  const rawLow = (vertical ? box.left : box.top) * (across - 1);
  const rawHigh = (vertical ? box.right : box.bottom) * (across - 1);
  // Reserve in-frame flank samples for a close-up without moving the box
  // along the outsole's length. Large changes make the patch unreliable.
  const low = inset ? Math.max(rawLow, (across - 1) * 0.09) : rawLow;
  const high = inset ? Math.min(rawHigh, (across - 1) * 0.91) : rawHigh;
  const span = high - low;
  if (!pixels || pixels.length !== width * height * 3 ||
      span < 12 || span < 0.75 * (rawHigh - rawLow) ||
      low - span * 0.1 < 0 || high + span * 0.1 > across - 1) return null;

  function inspect(end) {
    const index = (cross, depth) => {
      const x = Math.round(cross);
      const y = end ? length - 1 - depth : depth;
      return (vertical ? y * width + x : x * width + y) * 3;
    };
    const difference = (a, b) => Math.hypot(
      pixels[a] - pixels[b], pixels[a + 1] - pixels[b + 1], pixels[a + 2] - pixels[b + 2],
    );
    const flanks = [low - span * 0.1, high + span * 0.1];
    const similarToBackground = (cross, depth) => flanks.some((flank) =>
      difference(index(cross, depth), index(flank, depth)) < CONTRAST_LIMIT);
    const lip = Math.max(1, Math.round(length * 0.01));
    const near = Math.max(2, Math.round(length * 0.02));
    const interiorDepths = [0.04, 0.07, 0.11].map((fraction) => Math.round(length * fraction));
    let cut = 0;
    const clear = interiorDepths.map(() => 0);
    for (let n = 0; n < SAMPLE_COUNT; n++) {
      const cross = low + span * (0.08 + n * 0.84 / (SAMPLE_COUNT - 1));
      if (!similarToBackground(cross, 0) && !similarToBackground(cross, near) &&
          difference(index(cross, 0), index(cross, near)) < CONTRAST_LIMIT) cut++;
      if (similarToBackground(cross, 0) && similarToBackground(cross, lip)) {
        interiorDepths.forEach((depth, i) => {
          if (!similarToBackground(cross, depth)) clear[i]++;
        });
      }
    }
    return {
      state: cut >= REQUIRED_VOTES ? "touching" : Math.max(...clear) >= REQUIRED_VOTES ? "clear" : "uncertain",
      touchingVotes: cut,
      clearVotes: Math.max(...clear),
    };
  }
  return [inspect(false), inspect(true)];
}

export function compareOutsoleCompleteness(photo, traces, result, grid, localization, inset = false) {
  const scored = traces.map((trace) => trace?.scoredView).filter(Boolean)
    .sort((a, b) => b.score - a.score);
  const [best] = scored;
  if (!photo || !best) return { recovery: result, combined: result, reason: "no-scored-view" };
  const { box } = best;
  const vertical = (box.bottom - box.top) * photo.bounds.height >= (box.right - box.left) * photo.bounds.width;
  const evidence = inspectOutsoleEnds(photo.edgePixels, grid.width, grid.height, box, vertical, inset);
  if (!evidence) return { recovery: result, combined: result, reason: "no-flank-reference" };

  const distances = vertical ? [box.top, 1 - box.bottom] : [box.left, 1 - box.right];
  const touches = evidence.some(({ state }, end) => state === "touching" && distances[end] <= 0.02);
  if (result.className !== "unknown") {
    return { recovery: result, combined: touches ? unknown : result, reason: touches ? "edge-veto" : "unchanged", evidence };
  }
  // Preserve strong prior clipping signals and wear disagreement. New results
  // need positive evidence of a real background gap at both ends.
  const recoverable = !localization.spillsAtEnd && !localization.reachesPixelEdge &&
    best.score >= 0.6 && best.aspectRatio >= 1.9 && best.maxSpill <= 0.02 &&
    scored.every((view) => view.className === best.className) &&
    evidence.every(({ state }) => state === "clear");
  const recovery = recoverable
    ? { className: best.className, confidence: Number(best.score.toFixed(3)) }
    : result;
  return { recovery, combined: recovery, reason: recoverable ? "two-visible-ends" : "insufficient-evidence", evidence };
}
