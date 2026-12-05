"""Audit trail: the record contract, the ledger writer and the no-new-numbers guard. No network."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from followthrough import audit, explain, llm  # noqa: E402
from followthrough.models import (  # noqa: E402
    Bridge, BridgeView, Flag, FlagCode, LlmAuditLog, LlmDecision, SourceLabel, SourceRef, from_dict, to_dict,
)

SCHEMA = {"type": "object", "properties": {"explanation": {"type": "string"}}}
SRC = SourceRef(label=SourceLabel.SIMULATED, file="data/bridges/docs/x.pdf", page=1, quote="Railing posts loose")


def fake_claude(answer, outcome="ok"):
    def ask(system, user, schema, model=None, effort=None, use_cache=True):
        llm._LAST_CALL.clear()
        llm._LAST_CALL.update({"outcome": outcome, "input_tokens": 600, "output_tokens": 150, "cost_usd": 0.00014})
        return answer
    return mock.Mock(side_effect=ask)


class AuditTests(unittest.TestCase):
    def setUp(self):
        self.ledger = Path(tempfile.mkdtemp()) / "llm_calls.jsonl"

    def ask(self, **kw):
        return audit.ask_claude_audited("sys", "user", SCHEMA, purpose="explain flag", target="flag:X:0",
                                        sources=[SRC], ledger=self.ledger, model="claude-haiku-5-5", effort="low", **kw)

    def test_call_writes_one_record_and_rerun_reuses_it(self):
        with mock.patch.object(llm, "ask_claude", fake_claude({"explanation": "ok"})) as call:
            out, rec = self.ask()
            again, rec2 = self.ask()
        self.assertEqual(call.call_count, 1)
        self.assertEqual((out, again), ({"explanation": "ok"}, {"explanation": "ok"}))
        self.assertEqual(rec.record_id, rec2.record_id)
        self.assertEqual((rec.usage.input_tokens, rec.cost_usd, rec.cache_hit, rec.decision.decision),
                         (600, 0.00014, False, LlmDecision.PENDING))
        self.assertEqual(rec.sources[0].quote, "Railing posts loose")
        self.assertEqual(len(self.ledger.read_text().splitlines()), 1)

    def test_no_key_writes_nothing(self):
        with mock.patch.object(llm, "ask_claude", fake_claude(None, outcome="no_api_key")):
            self.assertEqual(self.ask(), (None, None))
        self.assertFalse(self.ledger.exists())

    def test_api_error_is_recorded_and_retried(self):
        with mock.patch.object(llm, "ask_claude", fake_claude(None, outcome="rate_limited")):
            _, failed = self.ask()
        with mock.patch.object(llm, "ask_claude", fake_claude({"explanation": "ok"})):
            out, rec = self.ask()
        self.assertEqual(failed.error, "rate_limited")
        self.assertEqual((out, rec.error), ({"explanation": "ok"}, None))
        self.assertEqual(audit.load_ledger(self.ledger)[rec.record_id].error, None)

    def test_huge_prompt_keeps_excerpt_and_full_hash(self):
        rec = audit.build_record(provider="xai-grok-cli", model="grok", effort=None, purpose="p", system="s", user="x" * 9000)
        self.assertTrue(rec.prompt_truncated)
        self.assertLess(len(rec.user_prompt), 4100)
        self.assertEqual(rec.prompt_sha256, audit.prompt_hash("s", "x" * 9000))

    def test_log_round_trips_newest_first(self):
        a = audit.build_record(provider="anthropic", model="m", effort="low", purpose="p", system="s", user="1",
                               created_at="2026-12-05T10:00:00+00:00")
        b = audit.build_record(provider="anthropic", model="m", effort="low", purpose="p", system="s", user="2",
                               created_at="2026-12-05T11:00:00+00:00")
        log = audit.build_log([a, b])
        self.assertEqual([r.record_id for r in log.records], [b.record_id, a.record_id])
        raw = json.loads(json.dumps(to_dict(log)))
        self.assertEqual(to_dict(from_dict(LlmAuditLog, raw)), raw)


class ExplainGuardTests(unittest.TestCase):
    def setUp(self):
        self.ledger = Path(tempfile.mkdtemp()) / "llm_calls.jsonl"
        self.view = BridgeView(bridge=Bridge(structure_number="B160614RMDOTNBI", bdept="B-16-061", bin="4RM"))
        self.flag = Flag(code=FlagCode.WORK_DONE_PROBLEM_PERSISTS, plain_text="Railing reported again.", evidence=[SRC])

    def run_with(self, text):
        with mock.patch.object(audit, "LEDGER", self.ledger), \
                mock.patch.object(llm, "ask_claude", fake_claude({"explanation": text, "quotes": []})):
            return explain.explain_flag(self.view, 0, self.flag, None)

    def test_explanation_lands_with_its_record_id(self):
        rec = self.run_with("The railing fix did not hold.")
        self.assertEqual(self.flag.explanation, "The railing fix did not hold.")
        self.assertEqual(self.flag.audit_record_id, rec.record_id)

    def test_new_number_is_rejected(self):
        rec = self.run_with("Repair costs about 40000 dollars.")
        self.assertIsNone(self.flag.explanation)
        self.assertIsNone(self.flag.audit_record_id)
        self.assertTrue(rec.error.startswith("guard: new numbers"))


if __name__ == "__main__":
    unittest.main()
