"""Plain-language flag explanations from Claude, each with an audit record.

Runs for the bridges in FT_EXPLAIN (comma-separated BR. DEPT. numbers). Output that adds a
number not present in the prompt is rejected and left out of the dataset.
"""

from __future__ import annotations

import os
import re
from typing import List, Optional, Set

from followthrough.audit import ask_claude_audited, reject
from followthrough.models import BridgeView, Finding, Flag, LlmAuditRecord, SourceRef

DEMO_BRIDGES = "B-16-061,A-13-001,B-16-117"
PURPOSE = "explain flag"

SYSTEM = """You explain one warning flag from a bridge inspection review to a MassDOT district bridge engineer.
Use only the facts in the message. Do not add any number, date, quantity or rating that is not in the message.
Write at most two short sentences in plain words: what the flag means and why it matters for this bridge.
Quote the evidence text you relied on, exactly as given."""

SCHEMA = {
    "type": "object",
    "properties": {
        "explanation": {"type": "string"},
        "quotes": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["explanation", "quotes"],
    "additionalProperties": False,
}

NUMBER = re.compile(r"\d+(?:[.,]\d+)?")


def explain_bridges() -> Set[str]:
    raw = os.environ.get("FT_EXPLAIN", DEMO_BRIDGES)
    return {b.strip() for b in raw.split(",") if b.strip()}


def new_numbers(text: str, prompt: str) -> List[str]:
    allowed = set(NUMBER.findall(prompt))
    return [n for n in NUMBER.findall(text) if n not in allowed]


def _evidence_lines(sources: List[SourceRef]) -> str:
    lines = []
    for s in sources:
        where = s.file.split("/")[-1] + (f", page {s.page}" if s.page else "")
        lines.append(f"- {where}: {s.quote or s.note or '(no quote)'}")
    return "\n".join(lines) or "- (none)"


def prompt_for(view: BridgeView, flag: Flag, finding: Optional[Finding]) -> str:
    b = view.bridge
    parts = [
        f"Bridge: {b.bdept} ({b.facility_carried} over {b.feature_intersected}, {b.town})",
        f"Flag code: {flag.code.value}",
        f"Flag text: {flag.plain_text}",
    ]
    if finding:
        parts.append(
            f"Finding: {finding.element}: {finding.description} "
            f"(severity {finding.severity.value if finding.severity else 'not given'}, "
            f"urgency {finding.urgency.value if finding.urgency else 'not given'})"
        )
    parts.append("Evidence:\n" + _evidence_lines(flag.evidence))
    return "\n".join(parts)


def explain_flag(view: BridgeView, index: int, flag: Flag, finding: Optional[Finding]) -> Optional[LlmAuditRecord]:
    user = prompt_for(view, flag, finding)
    sn = view.bridge.structure_number
    out, rec = ask_claude_audited(
        SYSTEM, user, SCHEMA, purpose=PURPOSE, target=f"flag:{sn}:{index}", structure_numbers=[sn],
        bdepts=[view.bridge.bdept], finding_ids=[flag.finding_id] if flag.finding_id else [], sources=flag.evidence,
    )
    if not out or not rec or rec.error:
        return rec
    text = str(out.get("explanation", "")).strip()
    added = new_numbers(text, f"{SYSTEM}\n{user}")
    if not text or added:
        return reject(rec, f"guard: new numbers {added}" if added else "guard: empty explanation")
    flag.explanation = text
    flag.audit_record_id = rec.record_id
    return rec


def explain_views(views: List[BridgeView]) -> List[LlmAuditRecord]:
    wanted = explain_bridges()
    records: List[LlmAuditRecord] = []
    for view in views:
        if view.bridge.bdept not in wanted:
            continue
        reports = [view.current_report, view.prior_report, *view.other_reports]
        findings = {f.finding_id: f for r in reports if r for f in r.findings}
        for i, flag in enumerate(view.flags):
            rec = explain_flag(view, i, flag, findings.get(flag.finding_id or ""))
            if rec:
                records.append(rec)
    return records
