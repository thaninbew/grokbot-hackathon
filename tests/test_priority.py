"""Priority rules (skills/bridge-priority/SKILL.md). Unit rules always run; dataset checks run if a build exists."""
import json
import unittest
from pathlib import Path

from followthrough.priority import finding_tier

DATASET = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "dataset.json"


class TierRules(unittest.TestCase):
    def test_critical_and_immediate_are_p0(self):
        self.assertEqual(finding_tier("Critical", "ASAP", None, "", False)[0], "P0")
        self.assertEqual(finding_tier("Minor", "Immediate", None, "", False)[0], "P0")

    def test_critical_wording_coded_low_is_p0(self):
        self.assertEqual(finding_tier("Severe", "Prioritize", None, "load path compromised", False)[0], "P0")

    def test_repeated_not_done_is_p1_unless_routine(self):
        self.assertEqual(finding_tier("Moderate", "Prioritize", "REPEATED_NOT_DONE", "", False)[0], "P1")
        self.assertEqual(finding_tier("Minor", "Schedule", "REPEATED_NOT_DONE", "", False)[0], "P2")

    def test_minor_schedule_is_p3(self):
        self.assertEqual(finding_tier("Minor", "Schedule", "NEW", "", False)[0], "P3")


@unittest.skipUnless(DATASET.exists(), "run the build first")
class DatasetOrder(unittest.TestCase):
    def test_queue_sorted_by_tier_then_score(self):
        views = json.loads(DATASET.read_text())["bridges"]
        keys = [(v["extra"]["priority"]["tier"], v["extra"]["priority"].get("awaiting_check", False), -v["extra"]["priority"]["score"]) for v in views]
        self.assertEqual(keys, sorted(keys))

    def test_b16061_is_p0(self):
        v = next(v for v in json.loads(DATASET.read_text())["bridges"] if v["bridge"]["bdept"] == "B-16-061")
        self.assertEqual(v["extra"]["priority"]["tier"], "P0")


    def test_miscoded_repaired_item_is_not_first(self):
        views = json.loads(DATASET.read_text())["bridges"]
        p0 = [v["bridge"]["bdept"] for v in views if v["extra"]["priority"]["tier"] == "P0"]
        if "B-16-586" in p0:
            self.assertEqual(p0[-1], "B-16-586")


if __name__ == "__main__":
    unittest.main()
