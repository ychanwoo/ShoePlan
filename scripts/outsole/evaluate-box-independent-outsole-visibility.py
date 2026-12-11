"""Replay an image-only outsole silhouette check using offline evaluator reports."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np


WEAR_CLASSES = ("inside", "insufficient", "neutral", "outside")
RETAKE = {"className": "unknown", "confidence": None}


def central_component(mask):
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    height, width = mask.shape
    center = labels[height // 4:3 * height // 4, width // 4:3 * width // 4]
    votes = np.bincount(center.ravel(), minlength=count)
    votes[0] = 0
    if not votes.any():
        return None
    label = votes.argmax()
    # Ignore compact objects and a segmentation that absorbs most of the frame.
    if stats[label, cv2.CC_STAT_HEIGHT] < height * 0.52:
        return None
    if not 0.08 <= stats[label, cv2.CC_STAT_AREA] / mask.size <= 0.82:
        return None
    return labels == label


def segment(image, radius, background_margin):
    height, width = image.shape[:2]
    y, x = np.ogrid[:height, :width]
    oval = (((x / (width - 1) - 0.5) / radius) ** 2
            + ((y / (height - 1) - 0.5) / 0.43) ** 2)
    seeds = np.full((height, width), cv2.GC_PR_BGD, dtype=np.uint8)
    seeds[oval < 1] = cv2.GC_PR_FGD
    border = max(1, round(width * background_margin))
    # Seed the long sides only. The algorithm may classify either end edge as foreground.
    seeds[height // 8:7 * height // 8, :border] = cv2.GC_BGD
    seeds[height // 8:7 * height // 8, -border:] = cv2.GC_BGD
    try:
        cv2.grabCut(image, seeds, None, np.zeros((1, 65)), np.zeros((1, 65)),
                    3, cv2.GC_INIT_WITH_MASK)
    except cv2.error:
        return None
    return central_component((seeds == cv2.GC_FGD) | (seeds == cv2.GC_PR_FGD))


def inspect_mask_end(mask):
    height, width = mask.shape
    rows = mask.sum(axis=1)
    # A broad strip continuing from the camera edge suggests a physically cut end.
    cut_depth = max(2, round(height * 0.02))
    shared_edge = mask[:cut_depth].all(axis=0).sum()
    if shared_edge >= 0.15 * width:
        return "clipped"
    # Require a clear background gap and foreground beyond it. Tiny gaps and
    # scattered pixels remain uncertain.
    gap = max(2, round(height * 0.025))
    near = max(gap + 1, round(height * 0.35))
    if not rows[:gap].any() and rows[gap:near].max() >= 0.25 * width:
        return "visible"
    return "uncertain"


def edge_texture(image, common_mask):
    """Measure fine contrast inside the shared silhouette at a candidate cut."""
    height, _ = common_mask.shape
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY).astype(np.float32)
    detail = np.abs(gray - cv2.GaussianBlur(gray, (0, 0), 1.5))
    inner_end = round(height * 0.065)
    support = common_mask[2:inner_end].copy()
    # Avoid treating the segmentation contour itself as tread texture.
    support = cv2.erode(support.astype(np.uint8), np.ones((3, 5), dtype=np.uint8)).astype(bool)
    tip = detail[2:inner_end][support]
    body = detail[round(height * 0.12):round(height * 0.35)]
    body_mask = common_mask[round(height * 0.12):round(height * 0.35)]
    body = body[body_mask]
    if tip.size < 25 or body.size < 25:
        return None
    return {
        "tipDetail": float((tip >= 4).mean()),
        "bodyDetail": float((body >= 4).mean()),
    }


def visibility_state(ends):
    if "clipped" in ends:
        return "clipped"
    return "visible" if ends == ["visible", "visible"] else "uncertain"


def estimate_visibility(image):
    height, width = image.shape[:2]
    if width > height:
        image = np.ascontiguousarray(image.transpose(1, 0, 2))
    height, width = image.shape[:2]
    uncertain = {"state": "uncertain", "ends": ["uncertain", "uncertain"],
                 "textureState": "uncertain", "textureEnds": ["uncertain", "uncertain"], "overlap": None}
    if width < 24:
        return uncertain
    small = cv2.resize(image, (max(24, round(width * 256 / height)), 256), interpolation=cv2.INTER_AREA)
    masks = [segment(small, radius, margin) for radius, margin in ((0.30, 0.025), (0.39, 0.065))]
    if any(mask is None for mask in masks):
        return uncertain
    first, second = masks
    common = np.logical_and(first, second)
    overlap = common.sum() / np.logical_or(first, second).sum()
    ends = []
    for pair in ((first, second), (first[::-1], second[::-1])):
        signals = [inspect_mask_end(mask) for mask in pair]
        ends.append(signals[0] if overlap >= 0.70 and signals[0] == signals[1] else "uncertain")
    details = [edge_texture(pixels, mask) if end == "clipped" else None
               for pixels, mask, end in zip((small, small[::-1]), (common, common[::-1]), ends)]
    texture_ends = [("uncertain" if end == "clipped" and
                    (stats is None or stats["tipDetail"] < max(0.15, stats["bodyDetail"] * 0.5)) else end)
                    for end, stats in zip(ends, details)]
    return {"state": visibility_state(ends), "ends": ends, "overlap": round(float(overlap), 3),
            "textureState": visibility_state(texture_ends), "textureEnds": texture_ends, "edgeTexture": details}


def apply_policy(row, visibility):
    baseline = row["after"]
    if visibility == "clipped":
        return RETAKE, RETAKE
    if baseline["className"] != "unknown" or visibility != "visible":
        return baseline, baseline
    trace = row["trace"]
    guards = trace.get("localization")
    if not guards or guards["spillsAtEnd"] or guards["reachesPixelEdge"]:
        return baseline, baseline
    scored = [view for name in ("full", "smaller")
              if (view := trace.get(name, {}).get("scoredView")) is not None]
    if not scored or len({view["className"] for view in scored}) != 1:
        return baseline, baseline
    best = max(scored, key=lambda view: view["score"])
    if best["score"] < 0.6 or best["aspectRatio"] < 1.9 or best["maxSpill"] > 0.02:
        return baseline, baseline
    # Reuse the existing wear scorer after the independent visibility check.
    return baseline, {"className": best["className"], "confidence": round(best["score"], 3)}


def summarize(rows, key):
    valid = [row for row in rows if row["expected"] in WEAR_CLASSES]
    invalid = [row for row in rows if row["expected"] == "unknown"]
    return {
        "valid": len(valid),
        "retakes": sum(row[key]["className"] == "unknown" for row in valid),
        "correct": sum(row[key]["className"] == row["expected"] for row in valid),
        "classes": {name: {
            "count": sum(row["expected"] == name for row in valid),
            "correct": sum(row["expected"] == row[key]["className"] == name for row in valid),
        } for name in WEAR_CLASSES},
        "invalidAccepted": {kind: {
            "count": sum(row.get("invalidCase") == kind and row[key]["className"] != "unknown" for row in invalid),
            "total": sum(row.get("invalidCase") == kind for row in invalid),
        } for kind in ("edgeCrop", "truncated")},
        "newWrongLabels": [row["name"] for row in valid if row["after"]["className"] == "unknown"
                           and row[key]["className"] not in (row["expected"], "unknown")],
        "changed": [
            {"name": row["name"], "expected": row["expected"], "before": row["after"]["className"],
             "after": row[key]["className"], "visibility": row["visibility"]["state"]}
            for row in rows if row["after"]["className"] != row[key]["className"]
        ],
    }


def replay(report, photos, review):
    uncertain = set(review["uncertainOriginals"])
    by_visibility = {"silhouette": {}, "texture": {}}
    rows = []
    cv2.setNumThreads(1)
    for row in report["rows"]:
        filename = row["reviewImage"]
        if Path(filename).name != filename:
            raise ValueError("Expected a numbered review image")
        path = photos / filename
        image = cv2.imread(str(path))
        if image is None:
            raise ValueError(f"Cannot read review image {filename}")
        cv2.setRNGSeed(42)
        visibility = estimate_visibility(image)
        veto, recovery = apply_policy(row, visibility["state"])
        texture_veto, texture_recovery = apply_policy(row, visibility["textureState"])
        category = row.get("invalidCase") or ("uncertainOriginal" if row["name"] in uncertain else "original")
        for name, state in (("silhouette", visibility["state"]), ("texture", visibility["textureState"])):
            by_visibility[name].setdefault(category, Counter())[state] += 1
        rows.append({key: row[key] for key in ("name", "expected", "after")} | {
            "invalidCase": row.get("invalidCase"), "visibility": visibility,
            "photoSha256": hashlib.sha256(path.read_bytes()).hexdigest(), "veto": veto, "recovery": recovery,
            "textureVeto": texture_veto, "textureRecovery": texture_recovery,
        })
    indexed = {row["name"]: row for row in rows}
    return {
        "modelSha256": report["weightsBenchmark"]["modelSha256"],
        "visibilityCounts": by_visibility,
        "comparison": {key: summarize(rows, key) for key in
                       ("after", "veto", "recovery", "textureVeto", "textureRecovery")},
        "reviewedCases": [indexed[item["name"]] | {"reviewedEnds": item["visibleEnds"]}
                          for item in review["focus"] if item["name"] in indexed],
        "rows": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--photos", type=Path, required=True)
    args = parser.parse_args()
    review = json.loads(Path(__file__).with_name("outsole-localization-review.json").read_text())
    print(json.dumps(replay(json.loads(args.report.read_text()), args.photos, review), indent=2))
