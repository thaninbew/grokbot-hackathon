"""The Hindsight card: one bridge's follow-through story, with a one-sentence summary from Claude."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from followthrough import llm
from followthrough.audit import ask_claude_audited, reject
from followthrough.explain import explain_bridges, new_numbers
from followthrough.models import BridgeView, LlmAuditRecord
from followthrough.plain import month_year

PURPOSE = "hindsight summary"

SYSTEM = """You are Hindsight, a tool that checks whether problems found in bridge inspections were followed up.
Write one plain-English sentence, at most 40 words, for a MassDOT district bridge engineer. Connect what the inspector reported, what work followed, and where the problem stands now.
Use only the facts in the message. Do not add any number, date, quantity or rating that is not in the message.
Do not recommend repairs, do not say whether the bridge is safe, and do not use inspection codes or jargon."""

SCHEMA = {
    "type": "object",
    "properties": {"sentence": {"type": "string"}},
    "required": ["sentence"],
    "additionalProperties": False,
}


def story(plain: Dict[str, Any]) -> List[Dict[str, Any]]:
    events: Dict[tuple, Dict[str, Any]] = {}
    for p in plain.get("problems", []):
        if p.get("minor") or p.get("fixed_since_first") or p.get("status") in ("NEW", "NO_PRIOR_REPORT"):
            continue
        for e in p.get("timeline", []):
            key = (e.get("date"), e.get("kind"))
            if key not in events or e.get("text") == "Reported again":
                events[key] = dict(e)
    timeline = sorted(events.values(), key=lambda e: e.get("date") or "")
    return timeline if len(timeline) >= 2 else []


def card_for(view: BridgeView) -> Optional[Dict[str, Any]]:
    plain = view.extra.get("plain") or {}
    timeline = story(plain)
    if not timeline:
        return None
    urgent = next((p for p in plain.get("problems", []) if p.get("tone") == "critical" and not p.get("minor")), None)
    return {
        "timeline": timeline,
        "act_today": any(s.get("when") == "Today" for s in plain.get("steps", [])),
        "headline": plain.get("headline"),
        "urgent": {"inspector_words": urgent.get("inspector_words"), "source": urgent.get("source")} if urgent else None,
        "text": None,
        "audit_record_id": None,
        "model": None,
    }


def prompt_for(view: BridgeView, card: Dict[str, Any]) -> str:
    plain = view.extra.get("plain") or {}
    start = card["timeline"][0].get("date") or ""
    shown = {e.get("text") for e in card["timeline"]}
    others = [w for w in view.work_orders if (w.date_opened or "") >= start and not any(w.work_order_id in (t or "") for t in shown)]
    kinds = sorted({w.work_type.lower() for w in others if w.work_type})
    lines = [f"Bridge: {plain.get('name') or view.bridge.bdept}, {view.bridge.town}", f"Headline: {plain.get('headline')}", "Open problems:"]
    for p in plain.get("problems", []):
        if p.get("minor") or p.get("fixed_since_first"):
            continue
        lines.append(f"- {p.get('problem')} Inspector wrote: \"{p.get('inspector_words')}\". History: {p.get('history')}")
    lines.append("Timeline:")
    lines += [f"- {month_year(e.get('date'))}: {e.get('text')}" for e in card["timeline"]]
    lines.append(f"Other work logged on the bridge since then: {len(others)} work orders ({', '.join(kinds) or 'none'}).")
    return "\n".join(lines)


def summarize(view: BridgeView, card: Dict[str, Any]) -> Optional[LlmAuditRecord]:
    user = prompt_for(view, card)
    sn = view.bridge.structure_number
    out, rec = ask_claude_audited(
        SYSTEM, user, SCHEMA, purpose=PURPOSE, target=f"hindsight:{sn}", structure_numbers=[sn],
        bdepts=[view.bridge.bdept], model=llm.JUDGMENT_MODEL,
        sources=[e for fl in view.flags for e in fl.evidence],
    )
    if not out or not rec or rec.error:
        return rec
    text = str(out.get("sentence", "")).strip()
    added = new_numbers(text, f"{SYSTEM}\n{user}")
    if not text or added:
        return reject(rec, f"guard: new numbers {added}" if added else "guard: empty sentence")
    card.update(text=text, audit_record_id=rec.record_id, model=rec.model)
    return rec


def hindsight_views(views: List[BridgeView]) -> List[LlmAuditRecord]:
    wanted = explain_bridges()
    records: List[LlmAuditRecord] = []
    for view in views:
        card = card_for(view)
        if not card:
            continue
        view.extra["hindsight"] = card
        if view.bridge.bdept in wanted:
            rec = summarize(view, card)
            if rec:
                records.append(rec)
    return records
