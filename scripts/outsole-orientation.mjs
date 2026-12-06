import sharp from "sharp";

export function rotateOutsolePhoto(image) {
  return sharp(image).autoOrient().rotate(180).png().toBuffer();
}

export function compareRotation(rows) {
  const transitions = {};
  let correctBoth = 0;
  let corrected = 0;
  let regressed = 0;
  for (const { expected, after, rotated } of rows) {
    if (after.className !== rotated.className) {
      const transition = `${after.className} -> ${rotated.className}`;
      transitions[transition] = (transitions[transition] ?? 0) + 1;
    }
    if (expected === "unknown") continue;
    if (after.className === expected) {
      if (rotated.className === expected) correctBoth++;
      else regressed++;
    } else if (rotated.className === expected) corrected++;
  }

  return { correctBoth, corrected, regressed, transitions };
}

export function summarizeSwappedSlots(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!row.group || !row.side) continue;
    const group = groups.get(row.group) ?? { L: [], R: [] };
    group[row.side].push(row);
    groups.set(row.group, group);
  }

  const summary = {
    completePairs: 0,
    missingSideGroups: 0,
    repeatedSideGroups: 0,
    differentLabelPairs: 0,
    pairsWithTwoResults: 0,
    pairsNeedingOneRetake: 0,
    pairsNeedingTwoRetakes: 0,
    slotAccuracy: { original: 0, swapped: 0, total: 0 },
  };

  // The API classifies each image independently. Reassign final results to
  // slots and compare against each physical side's original ground truth.
  for (const { L, R } of groups.values()) {
    if (L.length > 1 || R.length > 1) {
      summary.repeatedSideGroups++;
      continue;
    }
    if (!L.length || !R.length) {
      summary.missingSideGroups++;
      continue;
    }
    const [left] = L;
    const [right] = R;
    summary.completePairs++;
    if (left.expected !== right.expected) summary.differentLabelPairs++;
    const leftResult = left.after.className;
    const rightResult = right.after.className;
    if (leftResult === "unknown" && rightResult === "unknown") summary.pairsNeedingTwoRetakes++;
    else if (leftResult === "unknown" || rightResult === "unknown") summary.pairsNeedingOneRetake++;
    else {
      summary.pairsWithTwoResults++;
      summary.slotAccuracy.total += 2;
      summary.slotAccuracy.original += Number(leftResult === left.expected) + Number(rightResult === right.expected);
      summary.slotAccuracy.swapped += Number(rightResult === left.expected) + Number(leftResult === right.expected);
    }
  }
  return summary;
}
