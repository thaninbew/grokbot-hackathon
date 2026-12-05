"""One real Claude call through followthrough.llm (skips the disk cache). Usage: .venv/bin/python scripts/llm_smoke.py"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from followthrough import llm  # noqa: E402

SYSTEM = "You are a bridge inspection triage analyst. Return only JSON matching the schema. Quote the finding verbatim."
USER = (
    "Finding from B-16-061, printed urgency ASAP: "
    "\"100% section loss of bottom flange over 3 ft near south bearing; web perforated. Load path compromised.\" "
    "What urgency does this finding warrant?"
)
SCHEMA = {
    "type": "object",
    "properties": {
        "assessed_urgency": {"type": "string", "enum": ["Immediate", "ASAP", "Prioritize", "Schedule", "None"]},
        "quote": {"type": "string"},
    },
    "required": ["assessed_urgency", "quote"],
    "additionalProperties": False,
}

result = llm.ask_claude(SYSTEM, USER, SCHEMA, use_cache=False)
last = json.loads((llm.CACHE_DIR / "calls.jsonl").read_text().splitlines()[-1])
print("result:", json.dumps(result))
print("call:", json.dumps({k: last.get(k) for k in ("model", "effort", "outcome", "seconds", "input_tokens", "output_tokens", "cost_usd")}))
sys.exit(0 if result else 1)
