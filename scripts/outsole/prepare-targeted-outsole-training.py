"""Materialize a targeted training split without increasing the number of training images."""
import argparse
import hashlib
import importlib.util
import json
import re
import shutil
from collections import Counter
from pathlib import Path


spec = importlib.util.spec_from_file_location(
    "outsole_retraining_split", Path(__file__).with_name("prepare-outsole-retraining.py")
)
splitter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(splitter)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def shoe_side(row):
    return row.group, row.side


def load_selection(manifest, original_rows, excluded):
    sources = {row.image: row for row in original_rows}
    selected = {}
    seen_groups = set()
    for entry in manifest["selected"]:
        row = sources.get(Path(entry["image"]))
        group, side = entry["group"], entry["side"]
        if (row is None or shoe_side(row) != (group, side) or group in excluded
                or group in seen_groups or row.label != Path(entry["label"])
                or row.classes != (splitter.CLASSES.index(entry["expected"]),)
                or row.category != entry["expected"]
                or digest(row.label) != entry["labelSha256"]
                or entry["role"] not in {"hard", "control"}):
            raise ValueError(f"Invalid selected sample: {group}_{side}")
        selected[group, side] = row, entry["role"]
        seen_groups.add(group)
    if Counter(role for _, role in selected.values()) != {"hard": 15, "control": 40}:
        raise ValueError("Expected the reviewed #182 selection of 15 hard and 40 control examples")
    return selected


def resample(baseline, original, selected):
    budget = Counter(row.category for row in baseline)
    eligible_groups = {row.group for row in original}
    protected = {}
    optional = []
    for row in baseline:
        if row.group not in eligible_groups:
            continue
        key = shoe_side(row)
        if key in protected:
            optional.append(row)
        else:
            protected[key] = selected[key][0] if key in selected else row
    if not selected.keys() <= protected.keys():
        raise ValueError("The prior training set is missing one or more shortlisted shoe sides")

    sampled = list(protected.values())
    sampled.extend(row for row, role in selected.values() if role == "hard")
    required = Counter(row.category for row in sampled)
    # Keep the extra hard examples by taking their overflow from earlier inward repeats.
    overflow = required - budget
    budget.update(overflow)
    budget["inside"] -= overflow.total()
    remaining = budget - required
    uses = Counter(shoe_side(row) for row in sampled)
    for row in sorted(optional, key=lambda row: (
        "__repeat" in row.image.stem, shoe_side(row) in selected, row.image.name
    )):
        if remaining[row.category] > 0:
            sampled.append(row)
            uses[shoe_side(row)] += 1
            remaining[row.category] -= 1

    # Fill any remaining slots with eligible export variants from the same class.
    used_images = {re.sub(r"__repeat\d+(?=\.)", "", row.image.name) for row in sampled}
    for row in sorted(original, key=lambda row: (uses[shoe_side(row)], row.image.name)):
        if remaining[row.category] > 0 and (
            shoe_side(row) not in selected and row.image.name not in used_images
        ):
            sampled.append(row)
            uses[shoe_side(row)] += 1
            remaining[row.category] -= 1
    # Quarantined inward examples can exhaust the available distinct variants.
    for row in sorted(protected.values(), key=lambda row: (uses[shoe_side(row)], row.image.name)):
        if remaining[row.category] > 0 and shoe_side(row) not in selected:
            sampled.append(row)
            remaining[row.category] -= 1
    if Counter(row.category for row in sampled) != budget:
        raise ValueError("The eligible training photos cannot meet the targeted class budgets")
    return sampled


def prepare(baseline, export, inventory, manifest, destination):
    split, overlapping, _ = splitter.group_disjoint_export(export)
    report = json.loads((baseline / "split-report.json").read_text())
    reserved = (set(inventory["reservedGroups"]) | set(report["extraCropGroups"]) | overlapping
                | {row.group for key in ("valid", "test") for row in split[key]})
    held = set()
    for photo in manifest["reviewHoldback"]:
        match = splitter.SHOE_SIDE.match(Path(photo).name)
        if not match:
            raise ValueError(f"Cannot identify the held shoe for {photo}")
        held.add(match[1])
    excluded = reserved | held
    original = [row for row in split["train"] if row.group not in excluded]
    selected = load_selection(manifest, original, excluded)
    prior = splitter.read_images(baseline, "train")
    validation = splitter.read_images(baseline, "val")
    sampled = resample(prior, original, selected)
    if {shoe_side(row) for row in sampled} != {shoe_side(row) for row in prior if row.group not in excluded}:
        raise ValueError("Eligible shoe-side coverage changed")
    evaluation_hashes = {digest(row.image) for row in validation + split["valid"] + split["test"]}
    for filename in ("regression.json", "extra-crops.json"):
        evaluation_hashes.update(digest(Path(row["path"])) for row in json.loads((baseline / filename).read_text()))
    if any(row.group in excluded or digest(row.image) in evaluation_hashes for row in sampled):
        raise ValueError("A reserved shoe or evaluation photo entered training")

    destination.mkdir()
    shutil.copytree(baseline / "val", destination / "val", ignore=shutil.ignore_patterns("*.cache"))
    shutil.copyfile(baseline / "data.yaml", destination / "data.yaml")
    (destination / "train/images").mkdir(parents=True)
    (destination / "train/labels").mkdir()
    records = []
    for index, row in enumerate(sampled):
        stem = f"{row.image.stem}__target{index:04}"
        shutil.copyfile(row.image, destination / "train/images" / f"{stem}{row.image.suffix}")
        shutil.copyfile(row.label, destination / "train/labels" / f"{stem}.txt")
        records.append({"stem": stem, "image": str(row.image), "label": str(row.label)})
    receipt = {
        "imagesByClass": dict(Counter(row.category for row in sampled)),
        "originalImagesByClass": dict(Counter(row.category for row in prior)),
        "validationImages": len(validation),
        "trainingGroups": len({row.group for row in sampled}),
        "trainingShoeSides": len({shoe_side(row) for row in sampled}),
        "originalTrainingGroups": len({row.group for row in prior}),
        "originalTrainingShoeSides": len({shoe_side(row) for row in prior}),
        "reservedGroups": sorted(reserved),
        "heldGroups": sorted(held),
        "selected": [
            {"group": row.group, "side": row.side, "role": role, "image": str(row.image),
             "labelSha256": digest(row.label)}
            for row, role in selected.values()
        ],
        "trainingCopies": records,
    }
    (destination / "targeted-sampling.json").write_text(json.dumps(receipt, indent=2) + "\n")
    return {key: value for key, value in receipt.items() if key not in {"selected", "trainingCopies"}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("baseline", "export", "inventory", "selection", "output"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    args = parser.parse_args()
    report = prepare(
        args.baseline.resolve(), args.export.resolve(), json.loads(args.inventory.read_text()),
        json.loads(args.selection.read_text()), args.output.resolve()
    )
    print(json.dumps(report, indent=2))
