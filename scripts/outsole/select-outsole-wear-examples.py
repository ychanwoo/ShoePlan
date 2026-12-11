"""Select hard examples and controls after running the current outsole model."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

CLASSES = ("inside", "outside", "neutral", "insufficient")
DISCREPANCY_CLASSES = {"inside", "outside", "neutral"}


def selection_reason(expected, trace):
    result = trace["after"]["className"]
    if result == "unknown":
        return None, "retake separated from wear confusions"
    pair = trace.get("trace", {})
    if not pair.get("full") or not pair.get("smaller"):
        return None, "missing two-scale evidence"
    peaks = [pair[view]["ranked"] for view in ("full", "smaller")]
    if {expected, result} == {"inside", "outside"}:
        return "hard", "inward/outward swap"
    if result != expected:
        if {expected, result} <= DISCREPANCY_CLASSES:
            return "hard", "indeterminate/directional mixup"
        return "hard", "no-wear boundary mixup"
    if any(p[0]["name"] != expected for p in peaks):
        return "hard", "different leading wear classes across scales"
    if any(p[0]["score"] - p[1]["score"] <= 0.15 for p in peaks):
        return "hard", "close competing wear classes"
    if min(p[0]["score"] for p in peaks) >= 0.5:
        return "control", "both scales agree with the existing label"
    return None, "weak agreement"


def pick(rows, role, cap, used_groups, unavailable):
    chosen = []
    reason_counts = Counter()
    while len(chosen) < cap:
        eligible = [row for row in rows if row["role"] == role and row["group"] not in used_groups
                    and row["path"] not in unavailable]
        if not eligible:
            break
        # Rotate among observed error types so the sample does not collapse to one confusion.
        choice = min(eligible, key=lambda row: (
            reason_counts[row["reason"]], row["reason"] != "inward/outward swap",
            hashlib.sha256(Path(row["path"]).name.encode()).digest(),
        ))
        chosen.append(choice)
        used_groups.add(choice["group"])
        reason_counts[choice["reason"]] += 1
    return chosen


def select(inventory, traces, excluded_paths):
    samples = inventory["samples"]
    by_path = {row["name"]: row for row in traces["rows"]}
    if len(by_path) != len(traces["rows"]) or set(by_path) != {row["path"] for row in samples}:
        raise ValueError("Model traces must match the training inventory exactly")
    reserved = set(inventory["reservedGroups"])
    if any(row["group"] in reserved for row in samples):
        raise ValueError("Training/evaluation shoe overlap")
    evidence = []
    for row in samples:
        trace = by_path[row["path"]]
        if trace["expected"] != row["expected"]:
            raise ValueError("Training label changed between inventory and inference")
        if hashlib.sha256(Path(row["label"]).read_bytes()).hexdigest() != row["labelSha256"]:
            raise ValueError("Training label bytes changed after inventory")
        role, reason = selection_reason(row["expected"], trace)
        evidence.append({**row, "prediction": trace["after"], "role": role, "reason": reason})
    selected = []
    for label in CLASSES:
        rows = [row for row in evidence if row["expected"] == label]
        groups = set()
        selected.extend(pick(rows, "hard", 12, groups, excluded_paths))
        selected.extend(pick(rows, "control", 10, groups, excluded_paths))
    chosen_paths = {row["path"] for row in selected}
    counts = {label: {
        "inventorySides": sum(row["expected"] == label for row in evidence),
        "hard": sum(row["expected"] == label and row["role"] == "hard" for row in selected),
        "controls": sum(row["expected"] == label and row["role"] == "control" for row in selected),
        "retakes": sum(row["expected"] == label and row["prediction"]["className"] == "unknown" for row in evidence),
        "selectedGroups": len({row["group"] for row in selected if row["expected"] == label}),
    } for label in CLASSES}
    return {
        "modelSha256": traces["weightsBenchmark"]["modelSha256"], "counts": counts,
        "selected": selected, "excludedPaths": sorted(excluded_paths),
        "notSelected": [
            {"path": row["path"], "group": row["group"], "expected": row["expected"],
             "prediction": row["prediction"], "reason": row["reason"]}
            for row in evidence if row["path"] not in chosen_paths
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", type=Path, required=True)
    parser.add_argument("--traces", type=Path, required=True)
    parser.add_argument("--review", type=Path, help="Local JSON mapping a held-back photo path to its rationale")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    review = json.loads(args.review.read_text()) if args.review else {}
    result = select(json.loads(args.inventory.read_text()), json.loads(args.traces.read_text()), set(review))
    result["reviewHoldback"] = review
    with args.output.open("x") as destination:
        json.dump(result, destination, indent=2)
        destination.write("\n")
    print(json.dumps(result["counts"], indent=2))
