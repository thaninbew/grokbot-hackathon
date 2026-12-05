"""Integrations: STIP funding, MassDOT bid prices and crew assignment."""

from __future__ import annotations

import re
import statistics
from collections import defaultdict
from datetime import date, timedelta
from typing import Dict, List, Optional

from followthrough.models import (
    Bridge, Crew, CrewMatch, Finding, FundingMatch, FundingMatchType, PayItem, PriceEstimate, StipProject, WorkOrder,
)

# ----------------------------- funding (STIP) ------------------------------

ROUTE_RE = re.compile(r"^(I|US|ST|SR|RT)\s+(\d+)")


def route_tokens(facility: Optional[str]) -> List[str]:
    m = ROUTE_RE.match((facility or "").upper())
    if not m:
        return []
    kind, n = m.groups()
    if kind == "I":
        return [f"I-{n}", f"I {n}", f"INTERSTATE {n}"]
    if kind == "US":
        return [f"US {n}", f"US-{n}", f"ROUTE {n}", f"(US-{n})"]
    return [f"ROUTE {n}", f"RT {n}", f"RTE {n}", f"(ST {n})", f"ST {n}"]


def index_stip(projects: List[StipProject]) -> Dict[str, List[StipProject]]:
    idx: Dict[str, List[StipProject]] = defaultdict(list)
    for p in projects:
        for b in p.bridge_numbers:
            idx[b].append(p)
    return idx


def _dedupe(projects: List[StipProject]) -> List[StipProject]:
    """One row per project ID (the STIP repeats a project in each year it is funded); keep the earliest year
    and sum the programmed funds across years."""
    by_id: Dict[str, StipProject] = {}
    for p in sorted(projects, key=lambda p: (p.project_id, p.year or 0)):
        if p.project_id not in by_id:
            by_id[p.project_id] = StipProject(**{**p.__dict__, "extra": {"years": [p.year]}})
        else:
            q = by_id[p.project_id]
            q.total_programmed_funds = (q.total_programmed_funds or 0) + (p.total_programmed_funds or 0)
            q.extra.setdefault("years", []).append(p.year)
    return list(by_id.values())


def funding_for(bridge: Bridge, idx: Dict[str, List[StipProject]], projects: List[StipProject]) -> FundingMatch:
    named = _dedupe(idx.get(bridge.bdept, []))
    if named:
        p = named[0]
        years = sorted(set(p.extra.get("years", [p.year])))
        return FundingMatch(FundingMatchType.NAMED, named,
                            plain_text=f"STIP project {p.project_id} ({'-'.join(str(y) for y in (years[0], years[-1])) if len(years) > 1 else years[0]}) names this bridge.")
    tokens = route_tokens(bridge.facility_carried)
    town = (bridge.town or "").upper()
    related = []
    if tokens and town:
        for p in projects:
            desc = (p.description or "").upper()
            muni = (p.municipality or "").upper()
            if not (muni == town or (muni == "MULTIPLE" and town in desc)):
                continue
            if "BRIDGE" not in desc or not any(t in desc for t in tokens):
                continue
            if p.bridge_numbers and not any(f"ON {t}" in desc for t in tokens):
                continue  # a project about other named bridges that merely cross this route
            related.append(p)
    related = _dedupe(related)
    if related:
        return FundingMatch(FundingMatchType.POSSIBLY_RELATED, related,
                            plain_text=f"No STIP project names this bridge. Check whether project {related[0].project_id} covers it.")
    return FundingMatch(FundingMatchType.NONE, [], plain_text="No project in the 2026-2030 STIP names this bridge.")


# ----------------------------- prices --------------------------------------


def price_for(f: Finding, work_type: Optional[str], rules: dict, pay_items: List[PayItem]) -> Optional[PriceEstimate]:
    if not work_type:
        return None
    spec = rules["work_types"].get(work_type, {})
    wanted = {n.rstrip(".") for n in spec.get("pay_items", [])}
    rows = [p for p in pay_items if p.item_no.rstrip(".") in wanted and p.unit != "LS"]
    vals = [v for p in rows for v in (p.office_estimate_unit, p.low_bid_unit, p.avg_other_bids_unit) if v is not None]
    units = sorted({p.unit for p in rows if p.unit})
    unit = units[0] if len(units) == 1 else None
    pe = PriceEstimate(finding_id=f.finding_id, work_type=work_type,
                       pay_item_nos=sorted({p.item_no for p in rows}), pay_item_descriptions=sorted({p.description for p in rows}),
                       unit=unit, sources=[p.source for p in rows if p.source], basis_note=spec.get("price_note"))
    if not vals:
        pe.plain_text = "No comparable unit-priced pay item in the dataset."
        return pe
    pe.unit_price_low, pe.unit_price_high = min(vals), max(vals)
    conv = rules["unit_conversions"].get(f"{f.qty_unit}->{unit}")
    if conv and f.qty is not None:
        pe.qty_used = round(f.qty * conv, 2)
        pe.total_low = round(pe.unit_price_low * pe.qty_used, 2)
        pe.total_high = round(pe.unit_price_high * pe.qty_used, 2)
    items = ", ".join(pe.pay_item_nos)
    pe.plain_text = f"${pe.unit_price_low:,.0f} to ${pe.unit_price_high:,.0f} per {unit} (MassDOT 2026 bids, item {items})."
    if pe.total_low is not None:
        pe.plain_text += f" For {pe.qty_used:g} {unit}: ${pe.total_low:,.0f} to ${pe.total_high:,.0f}."
    elif f.qty is not None:
        pe.plain_text += f" The report counts this in {f.qty_unit}, so no total."
    return pe


# ----------------------------- crews ---------------------------------------


def _district_prefix(bridge: Bridge) -> str:
    return "D1-" if bridge.district == "01" else "D6-"


def _earliest(today: date, crew: Crew, winter_restricted: bool) -> date:
    d = today
    if crew.booked_through:
        d = max(d, date.fromisoformat(crew.booked_through) + timedelta(days=1))
    if winter_restricted and not crew.is_contractor and (d.month == 12 or d.month <= 3):
        d = date(d.year + (1 if d.month == 12 else 0), 4, 1)
    return d


class CrewPlanner:
    def __init__(self, crews: List[Crew], work_orders: List[WorkOrder], rules: dict, today: date):
        self.crews, self.rules, self.today = crews, rules, today
        self.history: Dict[str, set] = defaultdict(set)  # work type -> crews that have done it
        self.hours: Dict[str, List[float]] = defaultdict(list)
        for w in work_orders:
            if w.work_type and w.crew:
                self.history[w.work_type].add(w.crew)
            if w.work_type and w.actual_hours is not None:
                self.hours[w.work_type].append(w.actual_hours)

    def plan(self, f: Finding, work_type: Optional[str], bridge: Bridge) -> Optional[CrewMatch]:
        if not work_type:
            return None
        spec = self.rules["work_types"].get(work_type, {})
        cap = spec.get("capability", "")
        winter = bool(spec.get("winter_restricted"))
        prefix = _district_prefix(bridge)
        local = [c for c in self.crews if c.crew.startswith(prefix)]
        state = [c for c in local if not c.is_contractor]
        contractor = next((c for c in local if c.is_contractor), None)
        blockers: List[str] = []
        if cap == "contract":
            options = [contractor] if contractor else []
            blockers.append("District crews cannot do this work (contract required).")
        elif cap == "history":
            done_types = spec.get("done_by_work_orders", [])
            options = [c for c in state if any(c.crew in self.history[t] for t in done_types)]
            if options:
                blockers.append("No crew lists this in CAN_DO; suggestion based on past work orders.")
        else:
            options = [c for c in state if any(cap.lower() in s.lower() for s in c.can_do)]
        if not options:
            return CrewMatch(f.finding_id, work_type, None, cap == "contract", None,
                             ["No crew in this district matches."], None, 0, plain_text="No crew found.")
        best = sorted(options, key=lambda c: (_earliest(self.today, c, winter), -(c.hours_per_week or 0), c.crew))[0]
        start = _earliest(self.today, best, winter)
        if best.booked_through and date.fromisoformat(best.booked_through) >= self.today:
            blockers.append(f"{best.crew} booked through {best.booked_through}.")
        if winter and not best.is_contractor and start.month == 4 and start.day == 1:
            blockers.append("Winter rule: no deck concrete or joint work Dec 1 to Mar 31.")
        if spec.get("contractor_note") and best.is_contractor:
            blockers.append(spec["contractor_note"])
        hist_type = (spec.get("done_by_work_orders") or [None])[0]
        hrs = self.hours.get(hist_type or "", [])
        median = round(statistics.median(hrs), 1) if hrs else None
        who = f"Contractor {best.crew}" if best.is_contractor else best.crew
        return CrewMatch(f.finding_id, work_type, best.crew, best.is_contractor, start.isoformat(), blockers, median, len(hrs),
                         plain_text=f"{who}, earliest {start.isoformat()}.")
