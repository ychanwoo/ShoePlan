"""Evaluate a regional tread classifier without modifying photo acceptance."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re

import cv2
import numpy as np
from scipy.optimize import minimize
from scipy.special import logsumexp, softmax


CLASSES = ("inside", "outside", "neutral", "insufficient")
TARGET = "inside"
OVERRIDABLE = {"outside", "neutral"}
LIMITS = (0.30, 0.40, 0.50, 0.60, 0.70, 0.80)
MARGINS = (0.00, 0.10, 0.20)
PHOTO_NAME = re.compile(r"^([a-z]+\d+)_([LR])$")


def photo_id(name):
    match = PHOTO_NAME.fullmatch(name)
    if not match:
        raise ValueError(f"Unexpected shoe-side name: {name}")
    return match.groups()


def patch_features(gray):
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    magnitude, angle = cv2.cartToPolar(gx, gy, angleInDegrees=True)
    direction = np.floor(angle % 180 / 22.5).astype(int)
    histogram = np.bincount(direction.ravel(), weights=magnitude.ravel(), minlength=8)
    texture = np.quantile(magnitude, [0.25, 0.50, 0.75, 0.90])
    return np.r_[histogram / max(histogram.sum(), 1), np.log1p(texture)]


def regional_features(image):
    # Keep side backgrounds and the extrema of the original crop out of the
    # descriptor. Each pair spans the forepart, midfoot or rear of the photo.
    level = cv2.GaussianBlur(image, (0, 0), 1.0).astype(np.float32)
    features = []
    for top, bottom in ((12, 56), (56, 104), (104, 148)):
        left = patch_features(level[top:bottom, 12:38])
        right = patch_features(level[top:bottom, 42:68])
        features.extend((left, right, left - right))
    return np.concatenate(features)


def describe(path, side):
    image = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if image is None:
        raise ValueError(f"Cannot read {path.name}")
    if image.shape[1] > image.shape[0]:
        image = cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE)
    crop = cv2.resize(image, (80, 160), interpolation=cv2.INTER_AREA)
    poses = [crop, cv2.rotate(crop, cv2.ROTATE_180)]
    if side == "L":
        poses = [cv2.flip(pose, 1) for pose in poses]
    return np.stack([regional_features(pose) for pose in poses])


def fit(samples):
    features = np.concatenate([describe(sample["path"], sample["side"]) for sample in samples])
    labels = np.repeat([CLASSES.index(sample["expected"]) for sample in samples], 2)
    sides = Counter((sample["expected"], sample["group"]) for sample in samples)
    class_groups = Counter(label for label, _ in sides)
    weights = np.repeat([1 / (sides[sample["expected"], sample["group"]] * class_groups[sample["expected"]])
                         for sample in samples], 2)
    weights /= weights.sum()
    center = np.average(features, axis=0, weights=weights)
    scale = np.sqrt(np.average((features - center) ** 2, axis=0, weights=weights)).clip(min=1e-5)
    x = np.c_[(features - center) / scale, np.ones(len(features))]
    targets = np.eye(len(CLASSES))[labels]
    regularization = 0.08

    def objective(flat):
        coefficients = flat.reshape(x.shape[1], len(CLASSES))
        logits = x @ coefficients
        loss = weights @ (logsumexp(logits, axis=1) - (logits * targets).sum(axis=1))
        penalty = regularization * np.square(coefficients[:-1]).sum() / 2
        residual = (softmax(logits, axis=1) - targets) * weights[:, None]
        gradient = x.T @ residual
        gradient[:-1] += regularization * coefficients[:-1]
        return loss + penalty, gradient.ravel()

    result = minimize(objective, np.zeros(x.shape[1] * len(CLASSES)), jac=True, method="L-BFGS-B")
    if not result.success:
        raise RuntimeError(f"Tread model failed to converge: {result.message}")
    return center, scale, result.x.reshape(x.shape[1], len(CLASSES))


def predict(features, model):
    center, scale, coefficients = model
    scores = softmax(np.c_[(features - center) / scale, np.ones(len(features))] @ coefficients, axis=1)
    return scores.mean(axis=0)


def replay_label(baseline, scores, policy):
    if baseline not in OVERRIDABLE or scores is None or policy is None:
        return baseline
    threshold, margin = policy
    if scores[0] >= threshold and scores[0] > max(scores[1:]) and scores[0] - max(scores[1:]) >= margin:
        return TARGET
    return baseline


def measure(rows, policy):
    matrix = {label: Counter() for label in (*CLASSES, "unknown")}
    changes = []
    clipped = {"edgeCrop": Counter(), "truncated": Counter()}
    for row in rows:
        label = replay_label(row["baseline"], row["scores"], policy)
        expected = row["expected"]
        matrix[expected][label] += 1
        if expected == "unknown":
            clipped[row["invalidCase"]]["total"] += 1
            clipped[row["invalidCase"]]["accepted"] += label != "unknown"
        if label != row["baseline"]:
            changes.append({"name": row["name"], "expected": expected, "before": row["baseline"], "after": label})
    return {
        "classes": {name: {"correct": matrix[name][name], "total": sum(matrix[name].values())} for name in CLASSES},
        "insideAsOutside": matrix["inside"]["outside"],
        "outsideAsInside": matrix["outside"]["inside"],
        "insideAsIndeterminate": matrix["inside"]["neutral"],
        "retakes": {"count": sum(matrix[name]["unknown"] for name in CLASSES),
                    "total": sum(sum(matrix[name].values()) for name in CLASSES)},
        "clipped": clipped,
        "changed": changes,
    }


def select_policy(tuning):
    baseline = measure(tuning, None)
    trials = []
    for threshold in LIMITS:
        for margin in MARGINS:
            policy = (threshold, margin)
            result = measure(tuning, policy)
            gain = result["classes"][TARGET]["correct"] - baseline["classes"][TARGET]["correct"]
            loss = sum(max(0, baseline["classes"][label]["correct"] - result["classes"][label]["correct"])
                       for label in CLASSES if label != TARGET)
            trials.append({"policy": policy, "inwardGain": gain, "otherClassLoss": loss, "metrics": result})
    ranked = sorted(trials, key=lambda row: (row["inwardGain"], -row["otherClassLoss"], *row["policy"]), reverse=True)
    safe = next((row for row in ranked if row["inwardGain"] > 0 and row["otherClassLoss"] == 0), None)
    return safe, ranked[0], trials


def read_report(path):
    data = json.loads(path.read_text())
    return data["rows"], data["weightsBenchmark"]["modelSha256"]


def prepare_rows(report, photos, model):
    rows = []
    for row in report:
        new = {"name": row["name"], "expected": row["expected"], "baseline": row["after"]["className"],
               "invalidCase": row.get("invalidCase"), "scores": None}
        if new["baseline"] in OVERRIDABLE:
            _, side = photo_id(row["name"].split(" (", 1)[0])
            filename = row["reviewImage"]
            if Path(filename).name != filename:
                raise ValueError("Expected a numbered review image")
            image = photos / filename
            new["scores"] = predict(describe(image, side), model).tolist()
            new["swappedScores"] = predict(describe(image, "R" if side == "L" else "L"), model).tolist()
        rows.append(new)
    return rows


def run(inventory, holdback, tuning_path, tuning_photos, test_path, test_photos):
    tuning, tuning_sha = read_report(tuning_path)
    test, test_sha = read_report(test_path)
    groups = lambda rows: {photo_id(row["name"])[0] for row in rows if row["expected"] in CLASSES}
    tuning_groups, test_groups = groups(tuning), groups(test)
    if tuning_sha != test_sha or tuning_groups & test_groups:
        raise ValueError("Expected the same baseline weights and disjoint evaluation groups")
    review = json.loads(holdback.read_text())["reviewHoldback"]
    held = {photo_id(Path(path).stem)[0] for path in review}
    samples = [sample for sample in inventory["samples"] if sample["group"] not in held]
    train_groups = {sample["group"] for sample in samples}
    if train_groups & (tuning_groups | test_groups | set(inventory["reservedGroups"])):
        raise ValueError("A reserved shoe group entered training")
    for sample in samples:
        label = Path(sample["label"]).read_bytes()
        if hashlib.sha256(label).hexdigest() != sample["labelSha256"]:
            raise ValueError(f"Training annotation changed for {sample['group']}")
    cv2.setNumThreads(1)
    model = fit(samples)
    tuning_rows = prepare_rows(tuning, tuning_photos, model)
    safe, diagnostic, trials = select_policy(tuning_rows)
    test_rows = prepare_rows(test, test_photos, model)
    active = safe["policy"] if safe else None
    return {
        "baselineModelSha256": tuning_sha,
        "trainingPhotos": Counter(sample["expected"] for sample in samples),
        "shoeGroups": {"train": len(train_groups), "validation": len(tuning_groups), "regression": len(test_groups)},
        "selectedPolicy": active,
        "validation": {"baseline": measure(tuning_rows, None), "selected": measure(tuning_rows, active),
                       "trials": trials},
        "regression": {"baseline": measure(test_rows, None), "selected": measure(test_rows, active),
                       "diagnosticPolicy": diagnostic["policy"], "diagnostic": measure(test_rows, diagnostic["policy"])},
        "rows": {"validation": tuning_rows, "regression": test_rows},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("inventory", "holdback", "tuning-report", "tuning-photos", "test-report", "test-photos"):
        parser.add_argument(f"--{option}", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(run(json.loads(args.inventory.read_text()), args.holdback, args.tuning_report,
                         args.tuning_photos, args.test_report, args.test_photos), indent=2))
