import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";

const { positionals } = parseArgs({ allowPositionals: true });
if (positionals.length !== 2) {
  throw new Error(`Usage: node ${basename(import.meta.filename)} CURRENT.json CANDIDATE.json`);
}
const [current, candidate] = positionals.map((path) => JSON.parse(readFileSync(path, "utf8")));
const review = JSON.parse(readFileSync(new URL("./outsole-localization-review.json", import.meta.url), "utf8"));
const currentRows = current.rows;
const candidateRows = candidate.rows;
const index = new Map(currentRows.map((row, position) => [row.name, position]));
if (index.size !== currentRows.length || currentRows.length !== candidateRows.length ||
    currentRows.some((row, i) => row.name !== candidateRows[i].name ||
      row.expected !== candidateRows[i].expected || row.invalidCase !== candidateRows[i].invalidCase)) {
  throw new Error("Expected matching, unique evaluation rows");
}
for (const name of [...review.uncertainOriginals, ...review.horizontalOriginals, ...review.focus.map((row) => row.name)]) {
  if (!index.has(name)) throw new Error(`Missing reviewed photo: ${name}`);
}

const uncertain = new Set(review.uncertainOriginals);
const horizontal = new Set(review.horizontalOriginals);
const groups = {
  visibleOriginals: (row) => row.expected !== "unknown" && !uncertain.has(row.name),
  uncertainOriginals: (row) => uncertain.has(row.name),
  edgeCrops: (row) => row.invalidCase === "edgeCrop",
  heavilyTruncated: (row) => row.invalidCase === "truncated",
};

function summarize(rows) {
  return Object.fromEntries(Object.entries(groups).map(([group, filter]) => {
    const selected = rows.filter(filter);
    const views = selected.map((row) => {
      const [start, end] = horizontal.has(row.name) ? ["left", "right"] : ["top", "bottom"];
      return [row.trace?.full, row.trace?.smaller].map((view) => {
        const box = view?.photoBox;
        return box ? { inside: box[start] >= 0 && box[end] <= 1, scored: Boolean(view.scoredView) } : null;
      });
    });
    return [group, {
      total: selected.length,
      photosWithoutBoxes: views.filter((pair) => pair.every((view) => !view)).length,
      photosWithAnEndOutside: views.filter((pair) => pair.some((view) => view?.inside === false)).length,
      photosWithBothViewsInside: views.filter((pair) => pair.every((view) => view?.inside)).length,
      photosWithAnInFrameScoredView: views.filter((pair) => pair.some((view) => view?.inside && view.scored)).length,
      classified: selected.filter((row) => row.after.className !== "unknown").length,
    }];
  }));
}

function focusView(row) {
  if (!row.trace?.localization) throw new Error(`Missing localization trace: ${row.name}`);
  return {
    result: row.after,
    guards: row.trace.localization,
    views: [row.trace.full, row.trace.smaller].map((view) => ({
      strongest: view.ranked[0].name,
      score: view.ranked[0].score,
      top: view.photoBox.top,
      bottom: view.photoBox.bottom,
      gate: view.gate,
      scoredView: view.scoredView,
    })),
  };
}

console.log(JSON.stringify({
  current: summarize(currentRows),
  candidate: summarize(candidateRows),
  cases: review.focus.map(({ name, visibleEnds }) => ({
    name,
    visibleEnds,
    current: focusView(currentRows[index.get(name)]),
    candidate: focusView(candidateRows[index.get(name)]),
  })),
}, null, 2));
