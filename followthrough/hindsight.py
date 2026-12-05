"""The Hindsight card: one bridge's follow-through story, built from the plain-language layer."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from followthrough.models import BridgeView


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
    }


def hindsight_views(views: List[BridgeView]) -> None:
    for view in views:
        card = card_for(view)
        if card:
            view.extra["hindsight"] = card
