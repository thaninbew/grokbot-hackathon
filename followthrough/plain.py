# pyright: basic, reportOptionalMemberAccess=false, reportArgumentType=false
"""Plain-language summary for a general audience (BridgeView.extra["plain"]).

Everything here is rewording of facts already computed by the pipeline. Translations of inspector wording
come from config/plain_language.json, so a reviewer can check every phrase. No AI is involved.
"""

from __future__ import annotations

import json
from datetime import date
from typing import Dict, List, Optional

from followthrough.config import ROOT
from followthrough.flags import is_possible_critical, is_urgency_mismatch
from followthrough.models import BridgeView, Finding, FindingStatus, FundingMatchType, Severity, Urgency

PLAIN_FILE = ROOT / "config" / "plain_language.json"
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December"]
OPEN = {FindingStatus.NEW, FindingStatus.WORSENED, FindingStatus.REPEATED_NOT_DONE,
        FindingStatus.REPEATED_WORK_LOGGED, FindingStatus.NO_PRIOR_REPORT}


def load_plain() -> dict:
    return json.loads(PLAIN_FILE.read_text(encoding="utf-8"))


def nice_date(iso: Optional[str], day: bool = True) -> str:
    if not iso:
        return "unknown date"
    y, m, d = int(iso[:4]), int(iso[5:7]), int(iso[8:10])
    return f"{MONTHS[m - 1]} {d}, {y}" if day else f"{MONTHS[m - 1]} {y}"


def short_date(iso: Optional[str]) -> str:
    return f"{MONTHS[int(iso[5:7]) - 1][:3]} {iso[:4]}" if iso else "Not set"


def duration(start_iso: str, end: date) -> str:
    s = date.fromisoformat(start_iso)
    months = (end.year - s.year) * 12 + (end.month - s.month) - (1 if end.day < s.day else 0)
    years, months = divmod(max(months, 0), 12)
    parts = []
    if years:
        parts.append(f"{years} year{'s' if years != 1 else ''}")
    if months or not years:
        parts.append(f"{months} month{'s' if months != 1 else ''}")
    return " ".join(parts)


def month_year(iso: Optional[str]) -> str:
    return f"{MONTHS[int(iso[5:7]) - 1]} {iso[:4]}" if iso else "an unknown date"


def history_for(c, f: Finding, wt: Optional[str], rules: dict, work_orders, prior_date: Optional[str],
                cur_date: Optional[str], records_start: str, today: date) -> dict:
    """When was this problem first reported, and has anyone touched it since? Facts only."""
    spec = rules["work_types"].get(wt or "", {})
    fixing = set(spec.get("done_by_work_orders", []))
    related = set(spec.get("related_work_orders", []))
    repeated = c.prior_finding_id is not None
    first = prior_date if repeated and prior_date else (f.report_id.rsplit("_", 1)[-1] if f.report_id else cur_date)
    mine = [w for w in work_orders if w.work_type in fixing | related and w.date_opened]
    done = sorted((w for w in mine if w.status == "Closed"), key=lambda w: w.date_opened)
    pending = [w for w in mine if w.status in ("Open", "Scheduled", "Deferred-winter")]
    fixes = [w for w in done if w.work_type in fixing and w.date_opened >= (first or "")]
    between = [w for w in fixes if w.date_opened <= (cur_date or "9999")]
    after = [w for w in fixes if w.date_opened > (cur_date or "9999")]
    last_fix = next((w for w in reversed(done) if w.work_type in fixing), None)
    last_rel = next((w for w in reversed(done) if w.work_type in related), None)
    timeline = []
    if repeated:
        timeline.append({"date": prior_date, "text": "Reported in inspection", "kind": "report"})
    for w in done:
        if w.date_opened >= (first or "") and (w.work_type in fixing or w.date_opened <= (cur_date or "9999")):
            timeline.append({"date": w.date_opened, "kind": "work" if w.work_type in fixing else "related",
                             "text": f"{w.work_type} ({w.work_order_id})"})
    timeline.append({"date": cur_date if repeated else first,
                     "text": "Reported again" if repeated else "First reported", "kind": "report"})
    for w in pending:
        timeline.append({"date": w.date_opened, "text": f"{w.work_type}: {w.status.lower()} ({w.work_order_id})",
                         "kind": "pending"})
    timeline.sort(key=lambda e: e["date"] or "")

    waiting = duration(first, today) if first and not after and not (between and not repeated) else None
    if after:
        line = (f"First reported {month_year(first)}. A repair was logged in {month_year(after[-1].date_opened)}, "
                f"after the latest inspection; the next inspection should confirm it worked.")
    elif repeated and between:
        line = (f"First reported {month_year(first)}. Repaired {month_year(between[-1].date_opened)}, "
                f"but reported again in {month_year(cur_date)}.")
    elif repeated:
        line = f"First reported {month_year(first)} and still there in {month_year(cur_date)}. "
        if first < records_start:
            line += f"No repair of this kind in the repair records (they start {month_year(records_start)})."
        else:
            line += f"No repair of this kind logged in the {duration(first, today)} since."
    else:
        line = f"First reported {month_year(first)}."
        if not fixing:
            line += " Needs contract work; no repair of this kind on record."
        elif last_fix:
            line += f" Last repair of this kind: {month_year(last_fix.date_opened)}, before this inspection."
        else:
            line += " No repair of this kind on record."
    if last_rel and not after and last_rel.date_opened >= (first or ""):
        line += f" Related work: {last_rel.work_type.lower()} in {month_year(last_rel.date_opened)}."
    if pending:
        line += f" On the schedule: {pending[0].work_type.lower()} ({pending[0].status.lower()})."
    last = last_fix
    fixes_since = after or between
    return {"first_reported": first, "waiting": waiting, "fixed_since_first": bool(fixes_since),
            "repair_after_inspection": bool(after),
            "last_work": ({"date": last.date_opened, "id": last.work_order_id, "work_type": last.work_type} if last else None),
            "pending": [{"date": w.date_opened, "id": w.work_order_id, "work_type": w.work_type, "status": w.status} for w in pending],
            "history": line, "timeline": timeline}


def translate(f: Finding, cfg: dict) -> Dict[str, str]:
    text = (f.description or "").lower()
    for rule in cfg["findings"]:
        if rule["match"] in text:
            return {"problem": rule["problem"], "why": rule["why"]}
    return {"problem": f.description or "", "why": ""}


def money_range(lo: Optional[float], hi: Optional[float]) -> str:
    def k(n: float) -> str:
        return f"${n / 1e6:.1f}M" if n >= 1e6 else f"${n / 1e3:,.0f}k" if n >= 1e4 else f"${n:,.0f}"
    if lo is None or hi is None:
        return "Not priced"
    return k(lo) if round(lo) == round(hi) else f"{k(lo)} to {k(hi)}"


def who_plain(crew: Optional[str], contractor: bool) -> str:
    if not crew:
        return "No crew found"
    district = crew.split("-")[0].replace("D", "District ")
    if contractor:
        return f"{district} contract or competitive bid"
    return f"{district} bridge crew {crew.split('BRG')[-1]}" if "BRG" in crew else crew


def build_plain(v: BridgeView, findings: Dict[str, Finding], work_types: Dict[str, Optional[str]], cfg: dict,
                today: date, rules: dict, records_start: str, osm: Optional[dict] = None) -> dict:
    cur, prior = v.current_report, v.prior_report
    prior_year = (prior.inspection_date or "")[:4] if prior else None
    crew = {c.finding_id: c for c in v.crew_matches}
    price = {p.finding_id: p for p in v.prices}
    drafts_by_finding: Dict[str, List[str]] = {}
    for d in v.drafts:
        for fid in d.finding_ids:
            drafts_by_finding.setdefault(fid, []).append(d.draft_id)

    # ---- problems -------------------------------------------------------------------------------
    problems = []
    for c in v.comparisons:
        if c.status not in OPEN or not c.current_finding_id:
            continue
        f = findings[c.current_finding_id]
        urgent = is_possible_critical(f)
        t = translate(f, cfg)
        if urgent:
            tag, tone, rank = "Urgent", "critical", 0
        elif is_urgency_mismatch(f):
            tag, tone, rank = "Check the report", "warning", 1
            t = {"problem": t["problem"], "why": "The report calls this minor but also says to act immediately. "
                                                "Someone should check which is right."}
        elif c.status == FindingStatus.WORSENED:
            tag, tone, rank = "Getting worse", "warning", 1
        elif c.status == FindingStatus.REPEATED_NOT_DONE:
            tag, tone, rank = f"Not fixed since {prior_year}", "warning", 2
        elif c.status == FindingStatus.REPEATED_WORK_LOGGED:
            tag, tone, rank = "Repaired, but back", "warning", 3
        elif c.status == FindingStatus.NEW:
            tag, tone, rank = "New", "outline", 4
        else:
            tag, tone, rank = f"Reported {(f.report_id or '')[-10:-6]}", "secondary", 5
        minor = (not urgent and rank >= 4 and (f.severity in (None, Severity.MINOR))
                 and (f.urgency in (None, Urgency.SCHEDULE)))
        hist = history_for(c, f, work_types.get(f.finding_id), rules, v.work_orders,
                           prior.inspection_date if prior else None, cur.inspection_date, records_start, today)
        if hist["repair_after_inspection"] and not urgent:
            tag, tone, rank = "Repair logged since", "success", 6
        problems.append({
            **hist, "status": c.status.value,
            "finding_id": f.finding_id, "problem": t["problem"], "why": t["why"], "tag": tag, "tone": tone,
            "minor": minor, "inspector_words": f.description, "element": f.element,
            "severity": f.severity.value if f.severity else None, "urgency": f.urgency.value if f.urgency else None,
            "source": f.source.__dict__ if f.source else None, "_rank": (rank, -(f.urgency.rank if f.urgency else 0)),
        })
    problems.sort(key=lambda p: p["_rank"])
    for p in problems:
        p.pop("_rank")

    urgent = [p for p in problems if p["tone"] == "critical"]
    repeated = [p for p in problems if p["status"] in ("REPEATED_NOT_DONE", "REPEATED_WORK_LOGGED", "WORSENED")]
    worse = [c for c in v.comparisons if c.status == FindingStatus.WORSENED]
    unfixed = [p for p in repeated if not p["fixed_since_first"]]
    no_follow = min((p["first_reported"] for p in unfixed), default=None)
    waits = [(p["first_reported"], p) for p in problems if p["waiting"] and not p["minor"]]
    oldest = min(waits, key=lambda x: x[0])[1] if waits else None

    # ---- funding --------------------------------------------------------------------------------
    fm = v.funding
    if fm and fm.match_type == FundingMatchType.NAMED:
        p = fm.projects[0]
        years = sorted(set(p.extra.get("years", [p.year])))
        funding = {"status": "in_plan", "label": "In STIP", "project_id": p.project_id,
                   "text": f"The state's 5-year plan already includes a project for this bridge "
                           f"({years[0]}{'-' + str(years[-1]) if len(years) > 1 else ''}, "
                           f"{money_range(p.total_programmed_funds, p.total_programmed_funds)}).",
                   "detail": p.description}
    elif fm and fm.match_type == FundingMatchType.POSSIBLY_RELATED:
        p = fm.projects[0]
        funding = {"status": "maybe", "label": "Maybe in STIP", "project_id": p.project_id,
                   "text": "A planned project on the same road and town might cover this bridge. Someone needs to check.",
                   "detail": p.description}
    else:
        funding = {"status": "not_in_plan", "label": "Not in STIP", "project_id": None,
                   "text": "No project in the state's 5-year plan (the STIP) names this bridge, so funding for these repairs is unconfirmed.", "detail": None}

    # ---- summary --------------------------------------------------------------------------------
    n_open = len(problems)
    summary: List[str] = []
    if urgent:
        summary.append(f"{urgent[0]['problem']} An engineer should look at it today.")
    if n_open == 0:
        summary.append("No open problems need action right now.")
    else:
        line = f"The {nice_date(cur.inspection_date)} inspection lists {n_open} problem{'s' if n_open != 1 else ''}."
        if repeated and prior_year:
            line += (f" {len(repeated)} of them {'were' if len(repeated) > 1 else 'was'} already in the {prior_year} "
                     f"report and {'are' if len(repeated) > 1 else 'is'} still there.")
        if no_follow:
            line += (f" There has been no follow-through on {len(unfixed)} of them since {month_year(no_follow)}: "
                     f"no repair logged in {duration(no_follow, today)}.")
        if worse:
            line += f" {len(worse)} got worse."
        summary.append(line)
    if n_open:
        summary.append(funding["text"])

    if urgent:
        headline = urgent[0]["problem"]
    elif unfixed and no_follow:
        headline = f"{len(unfixed)} problem{'s' if len(unfixed) > 1 else ''} not fixed since {no_follow[:4]}"
    elif n_open:
        major = [p for p in problems if not p["minor"]]
        headline = f"{len(major)} problem{'s' if len(major) != 1 else ''} to schedule" if major else "Only minor upkeep"
    else:
        headline = "Nothing open"

    # ---- plan (one row per kind of repair) ------------------------------------------------------
    plan: List[dict] = []
    seen = set()
    for p in problems:
        fid = p["finding_id"]
        wt = work_types.get(fid)
        if not wt or wt in seen:
            continue
        seen.add(wt)
        cm, pe = crew.get(fid), price.get(fid)
        notes = []
        if cm and cm.contractor_needed:
            notes.append("State crews can't do this; needs contract work")
        if cm and cm.crew:
            c_obj = next((b for b in cm.blockers if "booked through" in b), None)
            if c_obj:
                until = c_obj.split('booked through ')[1].rstrip('.')
                notes.append(f"{'District contract' if cm.contractor_needed else 'Crew'} booked until {MONTHS[int(until[5:7]) - 1][:3]} {int(until[8:10])}, {until[:4]}")
            if any("Winter rule" in b for b in cm.blockers):
                notes.append("Winter rule: waits for April")
        if pe and pe.total_low is not None:
            cost = money_range(pe.total_low, pe.total_high)
        else:
            cost = "Needs a quote"
        cost_detail = pe.plain_text if pe and pe.plain_text else "No matching price in MassDOT's 2026 bids."
        same = [q for q in problems if work_types.get(q["finding_id"]) == wt]
        plan.append({
            "fix": cfg["fixes"].get(wt, wt), "work_type": wt, "who": who_plain(cm.crew if cm else None, bool(cm and cm.contractor_needed)),
            "when": short_date(cm.earliest_start) if cm else "Not set", "cost": cost, "cost_detail": cost_detail,
            "cost_low": pe.total_low if pe else None, "cost_high": pe.total_high if pe else None,
            "notes": notes, "finding_ids": [q["finding_id"] for q in same], "tone": same[0]["tone"],
            "draft_ids": sorted({d for q in same for d in drafts_by_finding.get(q["finding_id"], []) if "-WO-" in d}),
        })
    priced = [r for r in plan if r["cost_low"] is not None]
    total = None
    if priced:
        total = {"low": sum(r["cost_low"] for r in priced), "high": sum(r["cost_high"] for r in priced),
                 "priced": len(priced), "of": len(plan)}
        total["text"] = money_range(total["low"], total["high"])

    # ---- next steps -----------------------------------------------------------------------------
    steps: List[dict] = []
    if urgent:
        fid = urgent[0]["finding_id"]
        steps.append({"when": "Today", "text": "Tell the district bridge engineer about the urgent problem.",
                      "why": "Rules require possible critical problems to be reported right away, so an engineer can "
                             "decide whether to limit traffic.",
                      "draft_ids": [d for d in drafts_by_finding.get(fid, []) if "-CDL-" in d or "-FHWA-" in d]})
    for row in plan:
        if len(steps) >= 3:
            break
        first = next(p for p in problems if p["finding_id"] == row["finding_ids"][0])
        if first["minor"]:
            continue
        hire = "contract" in row["who"]
        verb = "Arrange contract work to" if hire else f"Ask {row['who']} to"
        fix = row["fix"][0].lower() + row["fix"][1:]
        why = {"Getting worse": f"It got worse since {prior_year}.",
               "Repaired, but back": "It was repaired, but the problem came back.",
               "Urgent": "This is the urgent problem above."}.get(first["tag"])
        if why is None:
            why = (f"It was in the {prior_year} report too, and no repair was logged."
                   if first["tag"].startswith("Not fixed") else f"Found in the {(cur.inspection_date or '')[:4]} inspection.")
        steps.append({"when": f"From {row['when']}" if row["when"] != "Not set" else "Soon",
                      "text": f"{verb} {fix}.", "why": why, "draft_ids": row["draft_ids"]})
    needs_money = funding["status"] != "in_plan" and (any("contract" in (r["work_type"] or "") for r in plan) or
                                                       (v.bridge.condition and v.bridge.condition.value == "P"))
    if needs_money:
        steps.append({"when": "This month", "text": "Confirm funding for the bigger repairs." if funding["status"] == "not_in_plan"
                      else "Check whether the nearby planned project covers this bridge.",
                      "why": funding["text"], "draft_ids": []})
    elif funding["status"] == "in_plan" and plan:
        steps.append({"when": "This month", "text": "Make sure the planned project includes these repairs.",
                      "why": funding["text"], "draft_ids": []})

    b = v.bridge
    facts = [f"Built {b.year_built}" if b.year_built else None,
             f"{b.adt:,} vehicles a day" if b.adt else None,
             {"G": "Good condition", "F": "Fair condition", "P": "Poor condition"}.get(b.condition.value) if b.condition else None]
    friendly = friendly_name(b.facility_carried, b.feature_intersected)
    aka = known_as(b, friendly, osm)
    stats = [
        {"icon": "alert", "value": str(n_open), "label": "open problem" + ("s" if n_open != 1 else ""),
         "tone": "critical" if urgent else None},
        {"icon": "history", "value": no_follow[:4] if no_follow else ("None" if prior else "n/a"),
         "label": "no follow-through since" if no_follow else (
             "old problems left unfixed" if prior else "no earlier report to compare"),
         "tone": "warning" if no_follow else None},
        {"icon": "clock", "value": oldest["waiting"] if oldest else "None", "label": "longest wait for a repair", "tone": None},
        {"icon": "banknote", "value": funding["label"], "label": "in the state's 5-year plan" if funding["status"] == "in_plan"
         else "funding unconfirmed: no STIP project names it" if funding["status"] == "not_in_plan" else "check the nearby project",
         "tone": "success" if funding["status"] == "in_plan" else "warning"},
    ]
    return {"stats": stats, "no_follow_through_since": no_follow, "unfixed_count": len(unfixed),
            "name": display_name(friendly, aka), "official_name": friendly, "known_as": aka,
            "search_terms": sorted({*aka, *(osm or {}).get("roads", []), *(osm or {}).get("bridge_names", [])}),
            "facts": [x for x in facts if x],
            "inspected": nice_date(cur.inspection_date), "headline": headline, "summary": summary, "problems": problems, "steps": steps[:4], "plan": plan,
            "plan_total": total, "funding": funding, "counts": {"open": n_open, "urgent": len(urgent),
                                                                "repeated": len(repeated),
                                                                "minor": sum(1 for p in problems if p["minor"])}}


# ---- friendly bridge names from NBI items 7 and 6A ------------------------------------------------

ABBR = {
    "ST": "St", "RD": "Rd", "AV": "Ave", "AVE": "Ave", "DR": "Dr", "LN": "Ln", "PKY": "Pkwy", "BLV": "Blvd",
    "CIR": "Circle", "SQ": "Sq", "MT": "Mtn", "R": "River", "RV": "River", "RI": "River", "BK": "Brook",
    "BR": "Branch", "BRNCH": "Branch", "UPPR": "Upper", "LOWR": "Lower", "SW": "SW", "N": "N", "S": "S", "E": "E",
    "W": "W", "NB": "northbound", "SB": "southbound", "EB": "eastbound", "WB": "westbound", "RR": "railroad",
    "MBTA": "MBTA", "CSX": "CSX", "AMTRAK": "Amtrak", "HOV": "HOV", "US": "US", "ROXBRY": "Roxbury",
    "SANDISFLD": "Sandisfield", "CLSSN": "Clesson", "WSHNGTN": "Washington", "DORCHSTR": "Dorchester",
    "STORRW": "Storrow", "MYSTC": "Mystic", "HUNTINGTN": "Huntington", "INTERLAKN": "Interlaken",
    "BELDNGVIL": "Beldingville", "SARATGA": "Saratoga", "CANTERBRY": "Canterbury", "EGRMNT": "Egremont",
    "BNINGTN": "Bennington", "VLY": "Valley", "CHAS": "Charles", "COMM": "Commonwealth", "CAMPBEL": "Campbell",
    "MORRSSEY": "Morrissey", "FNDRY": "Foundry", "FRNT": "Front", "RMP": "ramp", "RAMP": "ramp", "RAMPS": "ramps",
    "OFRP": "off-ramp", "ONRP": "on-ramp", "UNDRPS": "underpass", "PEDEST": "pedestrian", "PKNG": "parking", "ORNG": "Orange Line", "AMTRK": "Amtrak", "OFFRAMP": "off-ramp",
    "BOS": "Boston", "CONN": "connector", "INT": "interchange", "LN": "Line",
}


def _words(text: str) -> str:
    out = []
    for w in text.split():
        if w in ABBR:
            out.append(ABBR[w])
        elif any(ch.isdigit() for ch in w) or "/" in w or "&" in w:
            out.append(w)
        else:
            out.append(w.capitalize())
    return " ".join(out)


def _route(text: str) -> str:
    import re
    t = text.strip()
    t = re.sub(r"^I\s?(\d+)", r"I-\1", t)
    t = re.sub(r"^(?:ST|SR-?)\s?(\d+[A-Z]?)\b", r"Route \1", t)
    t = re.sub(r"^US\s?(\d+[A-Z]?)", r"US-\1", t)
    return t


def _nice(text: str) -> str:
    t = _route(text.strip())
    parts = t.split(" ")
    if parts[0].startswith(("I-", "US-")):
        return f"{parts[0]} {_words(' '.join(parts[1:]))}".strip()
    if parts[0] == "Route" and len(parts) > 1:
        return f"Route {parts[1]} {_words(' '.join(parts[2:]))}".strip()
    return _words(t)


def friendly_name(facility: Optional[str], feature: Optional[str]) -> str:
    fac = (facility or "").split("&")[0].strip()
    fac = _nice(fac[4:] if fac.startswith("HWY ") else fac)
    feat = (feature or "").strip()
    kind, _, body = feat.partition(" ")
    if kind == "WATER":
        feat = _words(body)
    elif kind == "RR":
        feat = f"{_words(body)} railroad".strip()
    else:
        if kind in ("HWY", "COMB", "TR", "OTHER"):
            feat = body
        feat = " and ".join(_nice(x) for x in feat.split("&") if x.strip())
    name = f"{fac} over {feat}" if feat else fac
    return name[:1].upper() + name[1:]


# ---- names people actually use (OpenStreetMap, see followthrough/names.py) -----------------------

import re as _re

NAMEWORTHY = _re.compile(r"Bridge|Skyway|Overpass|Viaduct|Turnpike|Expressway|Parkway|Connector|Tunnel", _re.I)
NICK = {"Massachusetts Turnpike": "Mass Pike"}
STOP = {"st", "street", "rd", "road", "ave", "avenue", "hwy", "the", "of", "over", "and", "n", "s", "e", "w"}


def _route_keys(text: str) -> set:
    """'I 90 WB' -> {'I90'}, 'ST 28 SB' -> {'MA28'}, 'US 1 RAMP' -> {'US1'}; OSM refs 'I 90;US 1' likewise."""
    keys = set()
    for kind, num in _re.findall(r"\b(I|US|ST|SR|MA|RT)[ -]?(\d+[A-Z]?)\b", text.upper()):
        keys.add(("MA" if kind in ("ST", "SR", "RT", "MA") else kind) + num)
    return keys


def _words_of(text: str) -> set:
    return {w for w in _re.findall(r"[a-z]{3,}", text.lower()) if w not in STOP}


def known_as(bridge, friendly: str, osm: Optional[dict]) -> List[str]:
    """Names of the road or structure the bridge itself carries, e.g. ['Massachusetts Turnpike'] or ['Tobin Bridge']."""
    if not osm:
        return []
    fac_routes = _route_keys(bridge.facility_carried or "")
    fac_words = _words_of(f"{bridge.facility_carried} {friendly.split(' over ')[0]}")
    out: List[str] = []
    for w in osm.get("ways", []):
        names = [w[k] for k in ("bridge:name", "official_name", "name") if w.get(k)]
        if not names:
            continue
        same_route = bool(fac_routes & _route_keys(w.get("ref", "")))
        same_words = any(fac_words & _words_of(n) for n in names)
        if not (same_route or same_words):
            continue
        for n in names:
            if NAMEWORTHY.search(n) and not _re.search(r"\b(Street|Road|Avenue|Way)$", n) and n not in out:
                out.append(n)
    return out


def display_name(friendly: str, aka: List[str]) -> str:
    """Lead with a famous structure name (Tobin Bridge); add a road nickname (Mass Pike) to interstates."""
    struct = next((n for n in aka if _re.search(r"\b(Bridge|Skyway|Overpass|Viaduct)$", n)), None)
    if struct:
        return struct
    nick = next((NICK[n] for n in aka if n in NICK), None)
    if nick and friendly.startswith(("I-", "US-")):
        head, _, rest = friendly.partition(" ")
        return f"{nick} ({head}) {rest}".strip()
    return friendly
