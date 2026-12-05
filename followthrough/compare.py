"""Compare the current report with the previous one and check the work orders in between."""

from __future__ import annotations

from difflib import SequenceMatcher
from typing import Dict, List, Optional, Tuple

from followthrough.models import Comparison, Finding, FindingStatus, Report, WorkOrder, rating_int
from followthrough.nbi import COMPONENT_TO_RATING_FIELD


def classify(f: Finding, rules: dict) -> Optional[str]:
    """Finding -> WORK_TYPE using the first matching rule in config/rules.json."""
    text = (f.description or "").lower()
    comp = (f.component or "").upper()
    for rule in rules["work_type_rules"]:
        if rule.get("components") and comp not in rule["components"]:
            continue
        if any(k in text for k in rule["match_any"]):
            return rule["work_type"]
    return None


def similarity(a: Finding, b: Finding) -> float:
    if (a.component or "").upper() != (b.component or "").upper() or (a.element or "").lower() != (b.element or "").lower():
        return 0.0
    return SequenceMatcher(None, (a.description or "").lower(), (b.description or "").lower()).ratio()


def match(prior: List[Finding], current: List[Finding], threshold: float) -> Tuple[List[Tuple[Finding, Optional[Finding], float]], List[Finding]]:
    """Greedy best-first matching. Returns (current, prior or None, score) pairs and unmatched prior findings."""
    pairs = sorted(((similarity(c, p), ci, pi) for ci, c in enumerate(current) for pi, p in enumerate(prior)), reverse=True)
    used_c, used_p, matched = set(), set(), {}
    for score, ci, pi in pairs:
        if score < threshold:
            break
        if ci in used_c or pi in used_p:
            continue
        used_c.add(ci)
        used_p.add(pi)
        matched[ci] = (pi, score)
    out = []
    for ci, c in enumerate(current):
        if ci in matched:
            pi, score = matched[ci]
            out.append((c, prior[pi], round(score * 100, 1)))
        else:
            out.append((c, None, 0.0))
    resolved = [p for pi, p in enumerate(prior) if pi not in used_p]
    return out, resolved


def _rating_drop(cur: Report, prior: Report, component: Optional[str]) -> Optional[str]:
    field = COMPONENT_TO_RATING_FIELD.get((component or "").upper())
    if not field:
        return None
    a, b = rating_int(getattr(prior.ratings, field)), rating_int(getattr(cur.ratings, field))
    if a is not None and b is not None and b < a:
        return f"{field} rating dropped from {a} to {b}"
    return None


def _changes(cur: Finding, prev: Finding, cur_rep: Report, prev_rep: Report, qty_pct: float) -> List[str]:
    notes = []
    if cur.severity and prev.severity and cur.severity.rank > prev.severity.rank:
        notes.append(f"severity {prev.severity.value} to {cur.severity.value}")
    if cur.urgency and prev.urgency and cur.urgency.rank > prev.urgency.rank:
        notes.append(f"urgency {prev.urgency.value} to {cur.urgency.value}")
    if cur.qty is not None and prev.qty and cur.qty_unit == prev.qty_unit and cur.qty > prev.qty * (1 + qty_pct / 100):
        notes.append(f"quantity {prev.qty:g} {prev.qty_unit} to {cur.qty:g} {cur.qty_unit}")
    drop = _rating_drop(cur_rep, prev_rep, cur.component)
    if drop:
        notes.append(drop)
    return notes


def compare_bridge(current: Report, prior: Optional[Report], extra_current: List[Finding], work_orders: List[WorkOrder],
                   rules: dict) -> List[Comparison]:
    """Current findings (plus same-cycle special-report findings) vs the previous report."""
    findings = list(current.findings) + list(extra_current)
    if prior is None:
        return [Comparison(status=FindingStatus.NO_PRIOR_REPORT, current_finding_id=f.finding_id,
                           change_notes=["No earlier report on file to compare with."]) for f in findings]
    lo, hi = prior.inspection_date or "", current.inspection_date or ""
    window = [w for w in work_orders if lo <= (w.date_opened or "") <= hi]
    pairs, resolved = match(prior.findings, findings, rules["match_threshold"])
    out: List[Comparison] = []
    for cur, prev, score in pairs:
        if prev is None:
            out.append(Comparison(status=FindingStatus.NEW, current_finding_id=cur.finding_id,
                                  change_notes=[f"Not in the {lo[:4]} report."]))
            continue
        wt = classify(cur, rules)
        spec = rules["work_types"].get(wt or "", {})
        done = [w for w in window if w.work_type in spec.get("done_by_work_orders", [])]
        related = [w for w in window if w.work_type in spec.get("related_work_orders", [])]
        notes = _changes(cur, prev, current, prior, rules["quantity_worse_pct"])
        if done:
            wo_note = (f"{len(done)} matching work order(s) logged between {lo} and {hi} "
                       f"({', '.join(w.work_order_id for w in done)}), but the finding is still reported.")
        elif wt and "(contract)" in wt:
            wo_note = f"No contract repair recorded between {lo} and {hi}."
        else:
            wo_note = f"No matching work order between {lo} and {hi}."
        if related:
            wo_note += (f" Related work: {', '.join(f'{w.work_type} ({w.work_order_id}, {w.date_opened})' for w in related)}. "
                        "An engineer should check whether it addressed this.")
        if notes:
            status = FindingStatus.WORSENED
        elif done:
            status = FindingStatus.REPEATED_WORK_LOGGED
        else:
            status = FindingStatus.REPEATED_NOT_DONE
        out.append(Comparison(
            status=status, current_finding_id=cur.finding_id, prior_finding_id=prev.finding_id, similarity=score,
            change_notes=notes or [f"Same as the {lo[:4]} report."], matched_work_order_ids=[w.work_order_id for w in done],
            work_order_note=wo_note, extra={"related_work_order_ids": [w.work_order_id for w in related]},
        ))
    for p in resolved:
        out.append(Comparison(status=FindingStatus.RESOLVED, prior_finding_id=p.finding_id,
                              change_notes=[f"In the {lo[:4]} report, not in the {hi[:4]} report."]))
    return out


def counts(comparisons: List[Comparison]) -> Dict[str, int]:
    out: Dict[str, int] = {}
    for c in comparisons:
        out[c.status.value] = out.get(c.status.value, 0) + 1
    return out
