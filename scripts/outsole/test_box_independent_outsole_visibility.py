import importlib.util
from pathlib import Path
import unittest

import cv2
import numpy as np


script = Path(__file__).with_name("evaluate-box-independent-outsole-visibility.py")
spec = importlib.util.spec_from_file_location("outsole_visibility", script)
visibility = importlib.util.module_from_spec(spec)
spec.loader.exec_module(visibility)


def fixture(top, bottom):
    image = np.full((256, 132, 3), (60, 100, 130), dtype=np.uint8)
    cv2.ellipse(image, (66, (top + bottom) // 2), (33, (bottom - top) // 2),
                0, 0, 360, (150, 35, 30), thickness=-1)
    return image


class VisibilityTest(unittest.TestCase):
    def setUp(self):
        cv2.setNumThreads(1)
        cv2.setRNGSeed(42)

    def test_visible_and_cut_ends_without_model_inputs(self):
        self.assertEqual(visibility.estimate_visibility(fixture(21, 236))["ends"], ["visible", "visible"])
        self.assertEqual(visibility.estimate_visibility(fixture(-35, 236))["ends"], ["clipped", "visible"])
        self.assertEqual(visibility.estimate_visibility(fixture(21, 290))["ends"], ["visible", "clipped"])

    def test_supports_sideways_photos_and_keeps_blank_frames_uncertain(self):
        sideways = np.ascontiguousarray(fixture(-35, 236).transpose(1, 0, 2))
        self.assertEqual(visibility.estimate_visibility(sideways)["ends"], ["clipped", "visible"])
        self.assertEqual(visibility.estimate_visibility(np.zeros_like(sideways))["state"], "uncertain")

    def test_edge_texture_distinguishes_smooth_shadow_from_tread_detail(self):
        mask = np.zeros((256, 132), dtype=bool)
        mask[:, 32:100] = True
        image = np.full((256, 132, 3), 120, dtype=np.uint8)
        image[0:23, 32:100] = 50
        self.assertLess(visibility.edge_texture(image, mask)["tipDetail"], 0.15)
        image[2:18:3, 32:100] = 130
        self.assertGreaterEqual(visibility.edge_texture(image, mask)["tipDetail"], 0.15)

    def test_veto_and_recovery_preserve_existing_strong_rejection_and_disagreement(self):
        no_result = {"className": "unknown", "confidence": None}
        result = {"className": "insufficient", "confidence": 0.81}
        scored = {"className": "insufficient", "score": 0.81, "aspectRatio": 2.3, "maxSpill": 0.005}
        trace = {"localization": {"spillsAtEnd": False, "reachesPixelEdge": False},
                 "full": {"scoredView": scored}, "smaller": {"scoredView": None}}
        rejected = {"after": no_result, "trace": trace}
        accepted = {"after": result, "trace": trace}
        self.assertEqual(visibility.apply_policy(accepted, "clipped"), (no_result, no_result))
        self.assertEqual(visibility.apply_policy(rejected, "uncertain"), (no_result, no_result))
        self.assertEqual(visibility.apply_policy(rejected, "visible"), (no_result, result))
        trace["localization"]["spillsAtEnd"] = True
        self.assertEqual(visibility.apply_policy(rejected, "visible"), (no_result, no_result))
        trace["localization"]["spillsAtEnd"] = False
        trace["smaller"]["scoredView"] = dict(scored, className="outside")
        self.assertEqual(visibility.apply_policy(rejected, "visible"), (no_result, no_result))


if __name__ == "__main__":
    unittest.main()
