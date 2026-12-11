"""Inventory annotated training shoe sides and select examples from model traces."""
import argparse
from collections import Counter, defaultdict
import hashlib
import importlib.util
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageOps, ImageStat

split_script = Path(__file__).with_name("prepare-outsole-retraining.py")
spec = importlib.util.spec_from_file_location("outsole_retraining_split", split_script)
splitter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(splitter)

CLASSES = splitter.CLASSES


def write_json(path, data):
    if path.exists():
        raise FileExistsError(path)
    path.write_text(json.dumps(data, indent=2) + "\n")


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def appearance(path):
    with Image.open(path) as source:
        rgb = ImageOps.exif_transpose(source).convert("RGB")
        white = Image.new("RGB", rgb.size, "white")
        is_content = ImageChops.difference(rgb, white).convert("L").point(lambda value: 255 if value > 10 else 0)
        box = is_content.getbbox()
        return (rgb.crop(box) if box else rgb).resize((24, 32), Image.Resampling.LANCZOS)


def inventory(export, crops, reserved_files, output):
    split, overlaps, _ = splitter.group_disjoint_export(export)
    reserved = {row.group for key in ("valid", "test") for row in split[key]}
    reserved_paths = {row.image for key in ("valid", "test") for row in split[key]}
    for filename in reserved_files:
        entries = json.loads(filename.read_text())
        reserved.update(row["group"] for row in entries)
        reserved_paths.update((filename.parent / row["path"]).resolve() for row in entries)
    for image in crops.glob("*/*"):
        match = splitter.SHOE_SIDE.match(image.name)
        if match and match[1] in (reserved | overlaps) and image.suffix.lower() in splitter.IMAGES:
            reserved_paths.add(image)
    reserved_hashes = {sha256(photo) for photo in reserved_paths}
    by_side = defaultdict(list)
    exact_alias_groups = set()
    for row in split["train"]:
        by_side[row.group, row.side].append(row)
        crop = crops / row.category / f"{row.group}_{row.side}.png"
        if sha256(row.image) in reserved_hashes or (crop.is_file() and sha256(crop) in reserved_hashes):
            exact_alias_groups.add(row.group)
    excluded = Counter()
    output.mkdir()
    pool = []
    for (_, side), rows in sorted(by_side.items()):
        group = rows[0].group
        if group in exact_alias_groups:
            excluded["exactCrossSplitImageDuplicate"] += 1
            continue
        if group in reserved:
            excluded["reservedShoeSides"] += 1
            continue
        labels = {row.classes for row in rows}
        if len(labels) != 1 or len(rows[0].classes) != 1:
            excluded["ambiguousYoloLabels"] += 1
            continue
        expected = CLASSES[rows[0].classes[0]]
        if expected != rows[0].category:
            excluded["filenameLabelMismatch"] += 1
            continue
        crop = crops / expected / f"{group}_{side}.png"
        if not crop.is_file():
            excluded["missingSourceCrop"] += 1
            continue
        # Export hashes do not identify the unaugmented variant. Prefer the
        # closest visual match to the source crop, with its original YOLO box.
        target = appearance(crop)
        distance, _, chosen = min((
            sum(ImageStat.Stat(ImageChops.difference(target, appearance(row.image))).mean) / 3,
            row.image.name, row,
        ) for row in rows)
        pool.append({
            "path": str(crop), "group": group, "side": side, "expected": expected,
            "image": str(chosen.image), "label": str(chosen.label), "labelSha256": sha256(chosen.label),
            "variants": len(rows), "exportAppearanceDistance": round(distance, 3),
        })
    write_json(output / "inventory.json", {
        "samples": pool, "reservedGroups": sorted(reserved | overlaps | exact_alias_groups), "excludedShoeSides": dict(excluded),
        "overlapGroupsExcluded": sorted(overlaps),
    })
    write_json(output / "training-probe.json", [
        {key: row[key] for key in ("path", "group", "expected")} | {"split": "test"} for row in pool
    ])
    print(f"Prepared {len(pool)} distinct training shoe sides across {len({r['group'] for r in pool})} shoes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--yolo", type=Path, required=True)
    parser.add_argument("--crops", type=Path, required=True)
    parser.add_argument("--reserve", type=Path, action="append", default=[])
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    inventory(args.yolo.resolve(), args.crops.resolve(), args.reserve, args.output.resolve())
