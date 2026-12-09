const classes = ["inside", "insufficient", "neutral", "outside"];

export function traceOutsoleView(output, bounds, decision) {
  const view = decision.scoreOutsoleView(output, bounds);
  const peaks = new Map();
  for (let offset = 0; offset < output.length; offset += 6) {
    const [x1, y1, x2, y2, score, classId] = Array.from(output.slice(offset, offset + 6));
    const name = classes[classId];
    if (!peaks.has(name) || score > peaks.get(name).score) {
      peaks.set(name, { score, box: [x1, y1, x2, y2] });
    }
  }
  const ranked = classes.map((name) => ({ name, ...peaks.get(name), score: peaks.get(name)?.score ?? 0 }))
    .sort((a, b) => b.score - a.score);
  const [top, runnerUp] = ranked;
  const [x1, y1, x2, y2] = top.box ?? [0, 0, 0, 0];
  const width = x2 - x1;
  const height = y2 - y1;
  const classMargin = top.score - runnerUp.score;
  const frameMargin = Math.min(x1 - bounds.left, y1 - bounds.top,
    bounds.left + bounds.width - x2, bounds.top + bounds.height - y2);
  let gate = "eligible";
  if (!view) {
    if (top.score < decision.MINIMUM_SCORE) gate = "score";
    else if (classMargin < decision.MINIMUM_CLASS_MARGIN) gate = "class-margin";
    else gate = "size";
  } else if (!view.hasMargin) gate = "frame-margin";
  else if (view.aspectRatio < 1.35) gate = "aspect-ratio";
  else if (view.aspectRatio < 1.9) gate = view.score >= 0.4 ? "wide-needs-second-view" : "wide-score";
  const photoBox = top.box ? {
    left: (x1 - bounds.left) / bounds.width,
    top: (y1 - bounds.top) / bounds.height,
    right: (x2 - bounds.left) / bounds.width,
    bottom: (y2 - bounds.top) / bounds.height,
  } : null;
  return { ranked, classMargin, frameMargin, width, height, gate, scoredView: view, photoBox };
}

export function traceOutsoleLocalization(photo, full, smaller, decision) {
  if (!photo || !full || !smaller) return null;
  const first = full.scoredView;
  const second = smaller.scoredView;
  const spillsAtEnd = decision.hasClippedOutsoleEnd(first, second);
  return {
    spillsAtEnd,
    reachesPixelEdge: first && second ? decision.hasOutsolePixelsAtEdge(photo, first, second) : null,
    closeUpGeometry: [first, second].map((view) => decision.supportsCloseUpNoWear(view)),
  };
}

export function traceOutsolePair(full, smaller, result, decision) {
  if (!full || !smaller) return { stage: "photo-quality" };
  if (result.className !== "unknown") return { stage: "classified" };
  const eligible = [full.scoredView, smaller.scoredView]
    .filter((view) => view?.hasMargin && view.aspectRatio >= 1.9)
    .sort((a, b) => b.score - a.score);
  if (eligible.length === 2 && eligible[0].className !== eligible[1].className &&
      eligible[0].score - eligible[1].score < decision.MINIMUM_CLASS_MARGIN) {
    return { stage: "between-view-class-conflict" };
  }
  return { stage: "no-qualifying-view-or-consensus" };
}
