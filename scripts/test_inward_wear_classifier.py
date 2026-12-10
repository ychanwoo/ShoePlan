import importlib.util
from pathlib import Path
import tempfile
import unittest

import cv2
import numpy as np


path = Path(__file__).with_name("evaluate-inward-wear-classifier.py")
spec = importlib.util.spec_from_file_location("inward_wear_classifier", path)
classifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(classifier)


class InwardWearClassifierTest(unittest.TestCase):
    def test_replay_only_changes_already_accepted_outward_or_indeterminate_labels(self):
        scores = [0.75, 0.10, 0.10, 0.05]
        for label in ("unknown", "insufficient", "inside"):
            self.assertEqual(classifier.replay_label(label, scores, (0.60, 0.20)), label)
        self.assertEqual(classifier.replay_label("outside", scores, (0.60, 0.20)), "inside")
        self.assertEqual(classifier.replay_label("neutral", [0.49, 0.45, 0.05, 0.01], (0.4, 0.1)), "neutral")

    def test_policy_selection_rejects_a_validation_tradeoff(self):
        rows = [{"name": "inside10_L", "expected": "inside", "baseline": "outside",
                 "scores": [0.8, 0.1, 0.08, 0.02]},
                {"name": "outside10_L", "expected": "outside", "baseline": "outside",
                 "scores": [0.84, 0.09, 0.05, 0.02]}]
        selected, diagnostic, _ = classifier.select_policy(rows)
        self.assertIsNone(selected)
        self.assertEqual((diagnostic["inwardGain"], diagnostic["otherClassLoss"]), (1, 1))
        rows[1]["scores"] = [0.31, 0.57, 0.1, 0.02]
        selected, _, _ = classifier.select_policy(rows)
        self.assertEqual((selected["inwardGain"], selected["otherClassLoss"]), (1, 0))

    def test_pose_pair_is_reversed_by_an_upside_down_photo(self):
        image = np.zeros((240, 120), dtype=np.uint8)
        image[26:87, 14:55] = 200
        with tempfile.TemporaryDirectory() as directory:
            upright = Path(directory) / "upright.png"
            rotated = Path(directory) / "rotated.png"
            cv2.imwrite(str(upright), image)
            cv2.imwrite(str(rotated), cv2.rotate(image, cv2.ROTATE_180))
            np.testing.assert_allclose(classifier.describe(upright, "L"),
                                       classifier.describe(rotated, "L")[::-1])


if __name__ == "__main__":
    unittest.main()
