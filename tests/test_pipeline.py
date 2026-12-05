# pyright: basic, reportOptionalMemberAccess=false
"""Pipeline tests on the real organizer files. Skipped if data/raw has not been fetched."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from followthrough.config import CURRENT_DIR, PRIOR_DIR  # noqa: E402

HAVE_DATA = (CURRENT_DIR / "B-16-061_4RM_Boston_routine_2024-03-20.pdf").exists()


@unittest.skipUnless(HAVE_DATA, "run `python -m followthrough fetch` first")
class ParserTests(unittest.TestCase):
    def test_b16061_2024(self):
        from followthrough.parse_report import parse_report
        r = parse_report(CURRENT_DIR / "B-16-061_4RM_Boston_routine_2024-03-20.pdf")
        self.assertEqual(r.structure_number, "B160614RMDOTNBI")
        self.assertEqual(r.inspection_date, "2024-03-20")
        self.assertEqual((r.ratings.deck, r.ratings.superstructure, r.ratings.substructure), ("6", "5", "6"))
        self.assertEqual(len(r.findings), 5)
        self.assertTrue(r.parse_complete)
        f5 = r.findings[4]
        self.assertIn("Load path compromised", f5.description)
        self.assertEqual((f5.severity.value, f5.urgency.value, f5.qty, f5.qty_unit), ("Critical", "ASAP", 1.0, "EA"))

    def test_all_reports_complete(self):
        from followthrough.parse_report import parse_report
        reps = [parse_report(p) for d in (CURRENT_DIR, PRIOR_DIR) for p in sorted(d.glob("*.pdf"))]
        self.assertEqual(len(reps), 90)
        self.assertEqual([r.report_id for r in reps if not r.parse_complete], [])


@unittest.skipUnless(HAVE_DATA, "run `python -m followthrough fetch` first")
class CompareTests(unittest.TestCase):
    def test_b16061_story(self):
        from followthrough.compare import compare_bridge
        from followthrough.load import load_rules, load_work_orders
        from followthrough.parse_report import parse_report
        cur = parse_report(CURRENT_DIR / "B-16-061_4RM_Boston_routine_2024-03-20.pdf")
        pri = parse_report(PRIOR_DIR / "B-16-061_4RM_Boston_routine_2022-04-20.pdf")
        wos = [w for w in load_work_orders() if w.structure_number == "B160614RMDOTNBI"]
        status = {c.current_finding_id.split("#")[1]: c.status.value for c in compare_bridge(cur, pri, [], wos, load_rules())}
        self.assertEqual(status, {"1": "REPEATED_WORK_LOGGED", "2": "REPEATED_NOT_DONE", "3": "REPEATED_NOT_DONE",
                                  "4": "NEW", "5": "NEW"})


if __name__ == "__main__":
    unittest.main()
