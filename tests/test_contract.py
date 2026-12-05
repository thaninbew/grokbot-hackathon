# pyright: basic, reportOptionalMemberAccess=false, reportCallIssue=false, reportArgumentType=false
"""Contract tests. Run with:  python -m unittest discover tests -v"""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from followthrough import contract_export  # noqa: E402
from followthrough.models import (  # noqa: E402
    Attention, Dataset, FindingStatus, Finding, Severity, Urgency, from_dict, load_dataset, to_dict,
)
from followthrough.nbi import bdept_from_structure_number, bin_from_structure_number, nbi_coord  # noqa: E402

FIXTURE = ROOT / "data" / "fixtures" / "B-16-061.json"


class FixtureTests(unittest.TestCase):
    def test_fixture_loads_into_typed_objects(self):
        ds = load_dataset(FIXTURE)
        self.assertIsInstance(ds, Dataset)
        view = ds.bridges[0]
        self.assertEqual(view.bridge.bdept, "B-16-061")
        self.assertEqual(view.attention, Attention.POSSIBLE_CRITICAL)
        self.assertIsInstance(view.current_report.findings[0], Finding)
        self.assertIsInstance(view.current_report.findings[4].severity, Severity)
        self.assertEqual(view.current_report.findings[4].urgency, Urgency.ASAP)
        self.assertIn(FindingStatus.REPEATED_NOT_DONE, {c.status for c in view.comparisons})

    def test_round_trip_is_lossless(self):
        raw = json.loads(FIXTURE.read_text(encoding="utf-8"))
        self.assertEqual(to_dict(from_dict(Dataset, raw)), raw)

    def test_unknown_keys_land_in_extra(self):
        f = from_dict(Finding, {"finding_id": "x#1", "report_id": "x", "item_no": 1, "my_new_field": 42})
        self.assertEqual(f.extra, {"my_new_field": 42})


class ExportTests(unittest.TestCase):
    def test_generated_contract_files_are_up_to_date(self):
        schema = json.loads((ROOT / "contract" / "followthrough.schema.json").read_text(encoding="utf-8"))
        self.assertEqual(schema, contract_export.build_schema(), "Run: python -m followthrough.contract_export")
        ts = (ROOT / "contract" / "types.ts").read_text(encoding="utf-8")
        self.assertEqual(ts, contract_export.build_typescript(), "Run: python -m followthrough.contract_export")
        web_ts = ROOT / "web" / "lib" / "contract.ts"
        if web_ts.exists():
            self.assertEqual(web_ts.read_text(encoding="utf-8"), contract_export.build_typescript(),
                             "Run: python -m followthrough.contract_export")


class NbiTests(unittest.TestCase):
    def test_coordinates(self):
        self.assertAlmostEqual(nbi_coord("42212817", longitude=False), 42.357825, places=5)
        self.assertAlmostEqual(nbi_coord("071092850", longitude=True), -71.157917, places=5)
        self.assertIsNone(nbi_coord("0", longitude=True))

    def test_structure_number_parts(self):
        self.assertEqual(bdept_from_structure_number("B160614RMDOTNBI"), "B-16-061")
        self.assertEqual(bin_from_structure_number("B160614RMDOTNBI"), "4RM")


if __name__ == "__main__":
    unittest.main()
