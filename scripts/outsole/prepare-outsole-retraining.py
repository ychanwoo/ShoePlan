"""Create group-disjoint retraining inputs without editing source annotations."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
import re
import shutil
from typing import NamedTuple

CLASSES = ("inside", "insufficient", "neutral", "outside")
SHOE_SIDE = re.compile(r"^((inside|insufficient|neutral|outside)\d+)_([LR])(?:_|\.)")
IMAGES = {".jpg", ".jpeg", ".png", ".webp"}


class LabeledPhoto(NamedTuple):
    image: Path
    label: Path
    group: str
    category: str
    side: str
    classes: tuple[int, ...]


def read_images(export, split):
    entries = []
    for image in sorted((export / split / "images").iterdir()):
        if image.suffix.lower() not in IMAGES:
            continue
        match = SHOE_SIDE.match(image.name)
        if not match:
            raise ValueError(f"Cannot identify the shoe-side group for {image.name}")
        label = export / split / "labels" / f"{image.stem}.txt"
        annotations = [line.split() for line in label.read_text().splitlines() if line.strip()]
        if not annotations or any(len(row) != 5 or row[0] not in {"0", "1", "2", "3"} for row in annotations):
            raise ValueError(f"Expected an existing four-class YOLO detection label for {image.name}")
        entries.append(LabeledPhoto(image, label, *match.groups(),
                                    tuple(sorted({int(row[0]) for row in annotations}))))
    return entries


def group_disjoint_export(export):
    if not re.search(r"^names:\s*\[\s*['\"]inside['\"]\s*,\s*['\"]insufficient['\"]\s*,\s*['\"]neutral['\"]\s*,\s*['\"]outside['\"]\s*\]",
                     (export / "data.yaml").read_text(), re.MULTILINE):
        raise ValueError("Unexpected label order")
    original = {name: read_images(export, name) for name in ("train", "valid", "test")}
    source_groups = {name: {row.group for row in rows} for name, rows in original.items()}
    seen = set.union(*source_groups.values())
    overlapping = {group for group in seen if sum(group in groups for groups in source_groups.values()) > 1}
    split = {name: [row for row in rows if row.group not in overlapping] for name, rows in original.items()}
    if any(not rows for rows in split.values()):
        raise ValueError("A clean split is empty")
    image_splits = {}
    for name, entries in split.items():
        for photo, *_ in entries:
            digest = hashlib.sha256(photo.read_bytes()).hexdigest()
            if image_splits.setdefault(digest, name) != name:
                raise ValueError(f"Identical image bytes occur in multiple splits: {photo.name}")

    return split, overlapping, seen


def prepare(export, crops, destination):
    split, overlapping, seen = group_disjoint_export(export)
    # Preserve coverage of unique shoes while increasing inward-wear representation.
    by_side = defaultdict(list)
    for row in split["train"]:
        by_side[row.group, row.side].append(row)
    sampled = []
    for rows in by_side.values():
        ordered = sorted(rows, key=lambda row: hashlib.sha256(row.image.name.encode()).digest())
        inward = all(row.classes == (0,) for row in ordered)
        sampled.extend(ordered[:3] * 2 if inward else ordered[:1])
    destination.mkdir()
    for name, entries in (("train", sampled), ("val", split["valid"])):
        for folder in ("images", "labels"):
            (destination / name / folder).mkdir(parents=True)
        occurrences = Counter()
        for photo, label, *_ in entries:
            occurrences[photo.name] += 1
            stem = photo.stem if occurrences[photo.name] == 1 else f"{photo.stem}__repeat{occurrences[photo.name]}"
            shutil.copyfile(photo, destination / name / "images" / f"{stem}{photo.suffix}")
            shutil.copyfile(label, destination / name / "labels" / f"{stem}.txt")

    (destination / "data.yaml").write_text(
        "train: train/images\nval: val/images\nnc: 4\nnames: [inside, insufficient, neutral, outside]\n"
    )
    regression = []
    independent = []
    for _, _, group, category, side, labels in split["test"]:
        expected = CLASSES[labels[0]] if len(labels) == 1 else "unknown"
        photo = crops / category / f"{group}_{side}.png"
        if photo.is_file():
            regression.append({"path": str(photo), "group": group, "split": "test", "expected": expected})
    for category in CLASSES:
        for photo in sorted((crops / category).iterdir()):
            match = SHOE_SIDE.match(photo.name)
            if photo.suffix.lower() in IMAGES and match and match[1] not in seen and match[2] == category:
                independent.append({"path": str(photo), "group": match[1], "split": "test", "expected": category})
    for name, rows in (("regression", regression), ("extra-crops", independent)):
        (destination / f"{name}.json").write_text(json.dumps(rows, indent=2) + "\n")
    receipt = {
        "overlapGroupsExcluded": sorted(overlapping),
        "groups": {name: sorted({row.group for row in rows}) for name, rows in split.items()},
        "originalSplitImagesAfterExclusions": {name: len(rows) for name, rows in split.items()},
        "sampledTrainingByFilenameCategory": dict(Counter(row.category for row in sampled)),
        "validationByFilenameCategory": dict(Counter(row.category for row in split["valid"])),
        "extraCropGroups": sorted({row["group"] for row in independent}),
    }
    (destination / "split-report.json").write_text(json.dumps(receipt, indent=2) + "\n")
    return receipt


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--yolo", type=Path, required=True)
    parser.add_argument("--crops", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    options = parser.parse_args()
    result = prepare(options.yolo.resolve(), options.crops.resolve(), options.output.resolve())
    print(json.dumps({**result, "groups": {name: len(groups) for name, groups in result["groups"].items()}}, indent=2))
