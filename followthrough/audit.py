"""LLM audit trail: one LlmAuditRecord per model call, kept in a committed ledger.

The ledger (data/audit/llm_calls.jsonl) is append-only and committed, so every teammate's
build shows the same AI text with the same record, with or without an API key.
"""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from followthrough import llm
from followthrough.config import PROCESSED, ROOT, WEB_PUBLIC
from followthrough.models import (
    LlmAuditLog, LlmAuditRecord, LlmUsage, SourceRef, dump_json, from_dict, to_dict,
)

LEDGER = ROOT / "data" / "audit" / "llm_calls.jsonl"
PROMPT_EXCERPT_CHARS = 4000
NOT_CALLED = {"no_api_key", "sdk_missing"}


def prompt_hash(system: str, user: str) -> str:
    return hashlib.sha256(f"{system}\n\n{user}".encode("utf-8")).hexdigest()


def record_id_for(provider: str, model: str, effort: Optional[str], digest: str, target: Optional[str]) -> str:
    key = json.dumps([provider, model, effort, digest, target], ensure_ascii=False)
    return "llm-" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]


def load_ledger(path: Optional[Path] = None) -> Dict[str, LlmAuditRecord]:
    """record_id -> latest record. Later lines win, so a retry after an error replaces it."""
    path = path or LEDGER
    out: Dict[str, LlmAuditRecord] = {}
    if not path.is_file():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            rec = from_dict(LlmAuditRecord, json.loads(line))
            out[rec.record_id] = rec
    return out


def append(rec: LlmAuditRecord, path: Optional[Path] = None) -> None:
    path = path or LEDGER
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(to_dict(rec), ensure_ascii=False, sort_keys=True) + "\n")


def build_record(
    *, provider: str, model: str, effort: Optional[str], purpose: str, system: str, user: str,
    target: Optional[str] = None, structure_numbers: Optional[List[str]] = None, bdepts: Optional[List[str]] = None,
    finding_ids: Optional[List[str]] = None, draft_ids: Optional[List[str]] = None,
    sources: Optional[List[SourceRef]] = None, output: Optional[Dict[str, Any]] = None, output_text: Optional[str] = None,
    usage: Optional[LlmUsage] = None, cost_usd: Optional[float] = None, latency_ms: Optional[int] = None,
    cache_hit: bool = False, error: Optional[str] = None, created_at: Optional[str] = None,
) -> LlmAuditRecord:
    """Provider-neutral record. Prompts over PROMPT_EXCERPT_CHARS keep an excerpt plus the full hash."""
    digest = prompt_hash(system, user)
    truncated = len(user) > PROMPT_EXCERPT_CHARS
    return LlmAuditRecord(
        record_id=record_id_for(provider, model, effort, digest, target),
        created_at=created_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        provider=provider, model=model, effort=effort, purpose=purpose, target=target,
        structure_numbers=structure_numbers or [], bdepts=bdepts or [], finding_ids=finding_ids or [],
        draft_ids=draft_ids or [], system_prompt=system,
        user_prompt=user[:PROMPT_EXCERPT_CHARS] + ("\n[... truncated; see prompt_sha256]" if truncated else ""),
        prompt_sha256=digest, prompt_chars=len(system) + len(user), prompt_truncated=truncated,
        sources=sources or [], output_text=output_text, output_json=output, usage=usage or LlmUsage(),
        cost_usd=cost_usd, latency_ms=latency_ms, cache_hit=cache_hit, error=error,
    )


def ask_claude_audited(
    system: str, user: str, schema: Dict[str, Any], *, purpose: str, target: Optional[str] = None,
    structure_numbers: Optional[List[str]] = None, bdepts: Optional[List[str]] = None,
    finding_ids: Optional[List[str]] = None, draft_ids: Optional[List[str]] = None,
    sources: Optional[List[SourceRef]] = None, model: Optional[str] = None, effort: Optional[str] = None,
    ledger: Optional[Path] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[LlmAuditRecord]]:
    """ask_claude plus an audit record. A ledger answer for the same prompt is reused without a call.

    Returns (output, record). No record when no call could be made (no key or no SDK).
    """
    model = model or llm.default_model()
    effort = effort or llm.default_effort()
    rid = record_id_for("anthropic", model, effort, prompt_hash(system, user), target)
    prior = load_ledger(ledger).get(rid)
    if prior and not prior.error:
        return prior.output_json, prior
    if prior and prior.error and prior.error.startswith("guard:"):
        return None, prior

    started = time.monotonic()
    out = llm.ask_claude(system, user, schema, model=model, effort=effort)
    call = llm.last_call() or {}
    outcome = str(call.get("outcome", ""))
    if outcome in NOT_CALLED:
        return None, None
    hit = outcome == "cache_hit"
    rec = build_record(
        provider="anthropic", model=model, effort=effort, purpose=purpose, system=system, user=user, target=target,
        structure_numbers=structure_numbers, bdepts=bdepts, finding_ids=finding_ids, draft_ids=draft_ids,
        sources=sources, output=out,
        usage=LlmUsage(
            input_tokens=call.get("input_tokens"), output_tokens=call.get("output_tokens"),
            cache_read_tokens=call.get("cache_read_input_tokens"),
        ),
        cost_usd=call.get("cost_usd"), latency_ms=int((time.monotonic() - started) * 1000), cache_hit=hit,
        error=None if outcome in ("ok", "cache_hit") else outcome or "unknown",
    )
    append(rec, ledger)
    return out, rec


def reject(rec: LlmAuditRecord, reason: str, ledger: Optional[Path] = None) -> LlmAuditRecord:
    """Mark a record's output as unused by a pipeline guard (for example a new number)."""
    rejected = replace(rec, error=reason)
    append(rejected, ledger)
    return rejected


def build_log(records: List[LlmAuditRecord], notes: Optional[List[str]] = None) -> LlmAuditLog:
    newest = sorted(records, key=lambda r: (r.created_at, r.record_id), reverse=True)
    return LlmAuditLog(generated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"), records=newest,
                       notes=notes or [])


def write_log(log: LlmAuditLog) -> None:
    dump_json(log, PROCESSED / "audit.json")
    dump_json(log, WEB_PUBLIC / "data" / "audit.json")
