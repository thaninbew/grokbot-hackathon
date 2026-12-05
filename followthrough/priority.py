"""Priority model v1: rule-gated tiers, then an explainable score inside each tier.

The rules are written out in skills/bridge-priority/SKILL.md; this module enforces them.
If the two disagree, this code wins and the mismatch is a bug.

- Tier (P0..P3) comes from fixed safety rules (MassDOT BIH ch. 4 s. 4.5.8, 23 CFR 650.313(q)).
  No weights and no AI.
- The score (0-100) only orders items inside a tier: exposure 35%, condition 30%, overdue 35%.
  Funding and crew availability never change the score; they decide the route.
- Results go in BridgeView.extra["priority"] (an additive contract change), and the queue
  sort becomes (tier, -score).
"""

from __future__ import annotations

import math
import re
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

from followthrough.models import BridgeView, FindingStatus, FlagCode, Severity, Urgency, rating_int

TIERS = ("P0", "P1", "P2", "P3")
DEADLINE_DAYS = {"Immediate": 1, "ASAP": 30, "Prioritize": 365, "Schedule": 730}
WEIGHTS = {"exposure": 0.35, "condition": 0.30, "overdue": 0.35}
CRITICAL_WORDING = re.compile(r"100% section loss|load path compromised|perforated|imminent failure", re.I)
QA_FLAGS = {
    FlagCode.EXTRACTED_RATING_DIFFERS_FROM_NBI,
    FlagCode.RATING_FINDING_MISMATCH,
    FlagCode.INSPECTOR_NOTED_INCONSISTENCY,
    FlagCode.CRITICAL_NOT_IMMEDIATE,
}


def _val(x: Any) -> Optional[str]:
    return getattr(x, "value", x)


def finding_tier(severity: Optional[str], urgency: Optional[str], status: Optional[str], text: str,
                 problem_persists: bool) -> Tuple[str, str]:
    """Return (tier, reason). The first rule that matches wins."""
    if severity == Severity.CRITICAL.value:
        return "P0", "severity Critical"
    if urgency == Urgency.IMMEDIATE.value:
        return "P0", "urgency Immediate"
    if CRITICAL_WORDING.search(text or ""):
        return "P0", "critical-structural wording, coded below Immediate"
    if urgency == Urgency.ASAP.value:
        return "P1", "urgency ASAP"
    if severity == Severity.SEVERE.value:
        return "P1", "severity Severe"
    if status == FindingStatus.WORSENED.value:
        return "P1", "worse than the last report"
    if status == FindingStatus.REPEATED_NOT_DONE.value and urgency != Urgency.SCHEDULE.value:
        return "P1", "recommended before, still not done"
    if problem_persists:
        return "P1", "work logged, problem persists"
    if urgency == Urgency.PRIORITIZE.value or severity == Severity.MODERATE.value:
        return "P2", f"{severity}/{urgency}"
    if status == FindingStatus.REPEATED_NOT_DONE.value:
        return "P2", "routine item repeated, not done"
    return "P3", f"{severity}/{urgency}"


def bridge_raise(v: BridgeView) -> Optional[str]:
    """Bridge-level P0 triggers. They raise the bridge's tier only, never its findings' tiers."""
    b = v.bridge
    ratings = b.ratings.as_dict() if b.ratings else {}
    low = [n for n in (rating_int(ratings.get(k)) for k in ("deck", "superstructure", "substructure", "culvert")) if n is not None]
    if low and min(low) <= 2:
        return f"NBI rating {min(low)} (2 or lower)"
    ch = rating_int(ratings.get("channel"))
    if ch is not None and ch <= 2:
        return f"NBI channel rating {ch}"
    item41 = (b.status_item41 or "").upper()
    if item41 in ("K", "D", "E"):
        return f"NBI item 41 = {item41} (closed, shored or temporary)"
    texts = " ".join((f.description or "") + " " + (f.recommendation_text or "") for f in v.current_report.findings)
    if re.search(r"posting required", texts, re.I) and item41 == "A":
        return "report says posting required, NBI item 41 still open"
    return None


def _exposure(v: BridgeView) -> float:
    b = v.bridge
    adt = b.adt or 0
    return 0.6 * min(1.0, math.log10(adt + 1) / 5) + (0.2 if b.nhs else 0.0) + 0.2 * min((b.detour_km or 0) / 20, 1.0)


def _condition(v: BridgeView) -> float:
    low = v.bridge.lowest_rating
    return (9 - low) / 9 if low is not None else 0.0


def _overdue(report_date: Optional[str], urgency: Optional[str], today: date) -> Tuple[float, Optional[int]]:
    if not report_date:
        return 0.0, None
    days = (today - date.fromisoformat(report_date[:10])).days
    return min(days / DEADLINE_DAYS.get(urgency or "Schedule", 730), 3) / 3, days


def _route(crew: Any, funding_none: bool, tier: str) -> str:
    if crew is None:
        return "NEEDS_DETAIL"
    if crew.contractor_needed:
        return "CAPITAL" if (funding_none and tier in ("P0", "P1")) else "CONTRACTOR"
    if crew.blockers:
        return "LATER_IN_HOUSE"
    return "READY_IN_HOUSE"


def apply(views: List[BridgeView], today: date) -> None:
    """Write extra["priority"] on every bridge and on its findings, then re-sort the views in place."""
    for v in views:
        comp = {c.current_finding_id: c for c in v.comparisons if c.current_finding_id}
        crews = {c.finding_id: c for c in v.crew_matches}
        persists = {c.current_finding_id for c in v.comparisons if _val(c.status) == FindingStatus.REPEATED_WORK_LOGGED.value}
        funding_none = bool(v.funding) and _val(v.funding.match_type) == "NONE"
        exposure, condition = _exposure(v), _condition(v)
        rdate = v.current_report.inspection_date
        plain_by_id = {p.get("finding_id"): p for p in (v.extra.get("plain") or {}).get("problems", []) if isinstance(p, dict)}
        items: List[Dict[str, Any]] = []
        for f in v.current_report.findings:
            sev, urg = _val(f.severity), _val(f.urgency)
            status = _val(comp[f.finding_id].status) if f.finding_id in comp else None
            tier, reason = finding_tier(sev, urg, status, f"{f.description or ''} {f.recommendation_text or ''}",
                                        f.finding_id in persists)
            overdue, days = _overdue(rdate, urg, today)
            score = round(100 * (WEIGHTS["exposure"] * exposure + WEIGHTS["condition"] * condition + WEIGHTS["overdue"] * overdue), 1)
            crew = crews.get(f.finding_id)
            plain = plain_by_id.get(f.finding_id, {})
            repaired_since = bool(plain.get("repair_after_inspection"))
            if tier == "P0" and reason == "urgency Immediate" and sev in (Severity.MINOR.value, Severity.MODERATE.value):
                reason = f"urgency Immediate on a {sev} finding: check the report coding"
            if repaired_since:
                reason += "; a repair was logged after the inspection (verify it)"
            item = {"finding_id": f.finding_id, "tier": tier, "reason": reason, "score": score,
                    "repair_logged_since": repaired_since,
                    "route": _route(crew, funding_none, tier), "days_since_report": days,
                    "deadline_days": DEADLINE_DAYS.get(urg or "Schedule", 730),
                    "earliest_start": crew.earliest_start if crew else None}
            f.extra["priority"] = item
            items.append(item)

        top = min(items, key=lambda i: (TIERS.index(i["tier"]), i["repair_logged_since"], -i["score"])) if items else None
        tier = top["tier"] if top else "P3"
        reason = top["reason"] if top else "no findings"
        raised = bridge_raise(v)
        if raised and tier != "P0":
            tier, reason = "P0", raised
        score = top["score"] if top else round(100 * (WEIGHTS["exposure"] * exposure + WEIGHTS["condition"] * condition), 1)
        qa = sorted({_val(fl.code) for fl in v.flags if fl.code in QA_FLAGS})
        counts = {t: sum(1 for i in items if i["tier"] == t) for t in TIERS}
        why = (f"{tier} because {reason}. Inside {tier}: exposure {exposure:.2f} (ADT {v.bridge.adt or 'not in the data'}"
               f"{', NHS' if v.bridge.nhs else ''}), condition {condition:.2f} (lowest rating "
               f"{v.bridge.lowest_rating if v.bridge.lowest_rating is not None else 'not in the data'}), "
               f"report {top['days_since_report'] if top else '?'} days old.")
        v.extra["priority"] = {
            "tier": tier, "reason": reason, "score": score, "route": top["route"] if top else None,
            "bridge_raise": raised, "finding_tiers": counts, "qa_flags": qa, "why": why,
            "components": {"exposure": round(exposure, 3), "condition": round(condition, 3)},
        }
        awaiting_check = bool(top and top["repair_logged_since"] and not raised)
        v.extra["priority"]["awaiting_check"] = awaiting_check
        v.sort_key = [TIERS.index(tier), int(awaiting_check), -score, -(v.bridge.adt or 0), v.bridge.structure_number]
    views.sort(key=lambda v: v.sort_key)
    for rank, v in enumerate(views, 1):
        v.extra["priority"]["rank"] = rank


def watchlist(views: List[BridgeView]) -> List[Dict[str, Any]]:
    """NBI-only watchlist: bridges in the organizer's 200 with NO inspection report on file, whose
    public NBI record alone says they need attention (closed, shored, posted or temporary; a rating
    of 3 or lower; or scour critical). They cannot be ranked like the others, so they are listed."""
    import csv

    from followthrough.config import BRIDGES_DIR

    path = BRIDGES_DIR / "DERIVED_bridges.csv"
    if not path.exists():
        return []
    have = {v.bridge.structure_number for v in views}
    status_words = {"K": "closed", "D": "open with temporary shoring", "E": "temporary structure",
                    "P": "posted for load", "R": "posted (other)", "B": "open, posting pending"}
    out: List[Dict[str, Any]] = []
    with path.open(newline="") as fh:
        for r in csv.DictReader(fh):
            if r["STRUCTURE_NUMBER_008"] in have:
                continue
            ratings = [int(r[k]) for k in ("DECK_COND_058", "SUPERSTRUCTURE_COND_059", "SUBSTRUCTURE_COND_060",
                                            "CHANNEL_COND_061", "CULVERT_COND_062") if r[k].strip().isdigit()]
            low = min(ratings) if ratings else None
            scour = r["SCOUR_CRITICAL_113"].strip()
            why = []
            if r["OPEN_CLOSED_POSTED_041"] in status_words:
                why.append(f"NBI item 41 = {r['OPEN_CLOSED_POSTED_041']} ({status_words[r['OPEN_CLOSED_POSTED_041']]})")
            if low is not None and low <= 3:
                why.append(f"lowest NBI rating {low}")
            if scour.isdigit() and int(scour) <= 3:
                why.append(f"scour critical (item 113 = {scour})")
            if why:
                sn = r["STRUCTURE_NUMBER_008"]
                out.append({"structure_number": sn, "bdept": f"{sn[0]}-{sn[1:3]}-{sn[3:6]}", "town": r["TOWN"],
                            "carries": r["FACILITY_CARRIED_007"].strip(), "adt": int(r["ADT_029"] or 0),
                            "lowest_rating": low, "why": "; ".join(why), "source": "DERIVED_bridges.csv (NBI 2025)"})
    out.sort(key=lambda x: (x["lowest_rating"] if x["lowest_rating"] is not None else 9, -x["adt"]))
    return out


if __name__ == "__main__":
    # Add priority to an existing build without re-parsing:
    #   FT_TODAY=2026-12-05 python -m followthrough.priority
    from followthrough.config import PROCESSED, WEB_PUBLIC, today
    from followthrough.models import dump_json, load_dataset

    for path in (WEB_PUBLIC / "data" / "dataset.json", PROCESSED / "dataset.json"):
        if path.exists():
            ds = load_dataset(str(path))
            apply(ds.bridges, today())
            ds.summary.extra["nbi_watchlist"] = watchlist(ds.bridges)
            dump_json(ds, path)
            top = [(v.bridge.bdept, v.extra["priority"]["tier"]) for v in ds.bridges[:3]]
            print(f"priority added to {path}: top {top}; NBI watchlist {len(ds.summary.extra['nbi_watchlist'])}")
