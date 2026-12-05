"""followthrough.llm without a key or network: disk-cache hits and the soft-fail path."""

import hashlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from followthrough import llm  # noqa: E402

SCHEMA = {"type": "object", "properties": {"urgency": {"type": "string"}}, "required": ["urgency"], "additionalProperties": False}


class AskClaudeTests(unittest.TestCase):
    def setUp(self):
        tmp = Path(tempfile.mkdtemp())
        self.cache = tmp / "llm"
        patches = [
            mock.patch.object(llm, "CACHE_DIR", self.cache),
            mock.patch.object(llm, "ENV_FILE", tmp / ".env"),
            mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "", "LLM_MODEL": "", "LLM_EFFORT": ""}),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def calls(self):
        return [json.loads(line) for line in (self.cache / "calls.jsonl").read_text().splitlines()]

    def test_no_key_returns_none_and_logs(self):
        self.assertIsNone(llm.ask_claude("sys", "user", SCHEMA))
        self.assertEqual(self.calls()[-1]["outcome"], "no_api_key")
        self.assertEqual(self.calls()[-1]["model"], "claude-haiku-5-5")

    def test_cache_hit_needs_no_key(self):
        payload = json.dumps(["claude-haiku-5-5", "low", "sys", "user", SCHEMA], sort_keys=True, ensure_ascii=False)
        self.cache.mkdir(parents=True)
        self.cache.joinpath(hashlib.sha256(payload.encode()).hexdigest() + ".json").write_text('{"urgency": "Immediate"}')
        self.assertEqual(llm.ask_claude("sys", "user", SCHEMA), {"urgency": "Immediate"})
        self.assertEqual(self.calls()[-1]["outcome"], "cache_hit")
        self.assertIsNone(llm.ask_claude("sys", "user", SCHEMA, effort="high"))

    def test_env_overrides_model(self):
        with mock.patch.dict(os.environ, {"LLM_MODEL": "claude-sonnet-5-5", "LLM_EFFORT": "medium"}):
            llm.ask_claude("sys", "user", SCHEMA)
        self.assertEqual((self.calls()[-1]["model"], self.calls()[-1]["effort"]), ("claude-sonnet-5-5", "medium"))

    def test_cost(self):
        usage = {"input_tokens": 1000, "output_tokens": 500, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}
        self.assertEqual(llm.cost_usd("claude-haiku-5-5", usage), 0.00035)
        self.assertEqual(llm.cost_usd("claude-sonnet-5-5", usage), 0.007)
        self.assertIsNone(llm.cost_usd("unknown-model", usage))


if __name__ == "__main__":
    unittest.main()
