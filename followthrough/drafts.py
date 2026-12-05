# pyright: basic, reportOptionalMemberAccess=false, reportArgumentType=false
"""Plain-language next steps and draft paperwork (templates; never sent)."""

from __future__ import annotations

from datetime import date
from typing import Dict, List, Optional

from followthrough.flags import is_possible_critical
from followthrough.models import (
    Attention, Bridge, Comparison, CrewMatch, Draft, DraftKind, Finding, FindingStatus, Flag, FlagCode, FundingMatch,
    FundingMatchType, NextStep, PriceEstimate, Report, Severity, SourceLabel, SourceRef, Urgency,
)

OPEN_STATUSES = {FindingStatus.NEW, FindingStatus.WORSENED, FindingStatus.REPEATED_NOT_DONE,
                 FindingStatus.REPEATED_WORK_LOGGED, FindingStatus.NO_PRIOR_REPORT}


def _short(text: Optional[str], n: int = 80) -> str:
    t = text or ""
    return t if len(t) <= n else t[: n - 1].rsplit(" ", 1)[0] + "..."


def _page(f: Finding) -> str:
    return f"report {f.report_id.rsplit('_', 1)[-1]}, page {f.source.page if f.source and f.source.page else 1}, item {f.item_no}"


def _d(iso: Optional[str]) -> str:
    from followthrough.plain import nice_date
    return nice_date(iso) if iso else "Not set"


def _bridge_line(bridge: Bridge) -> str:
    from followthrough.plain import friendly_name
    return (f"**{friendly_name(bridge.facility_carried, bridge.feature_intersected)}**, {bridge.town} · "
            f"Bridge {bridge.bdept} · Prepared {_d(_TODAY[0])}")


_TODAY = [None]


def build_drafts(bridge: Bridge, current: Report, prior: Optional[Report], findings: Dict[str, Finding],
                 comparisons: List[Comparison], work_types: Dict[str, Optional[str]], crew: Dict[str, CrewMatch],
                 prices: Dict[str, PriceEstimate], today: date, est_hours: Dict[str, Optional[float]]) -> List[Draft]:
    drafts: List[Draft] = []
    _TODAY[0] = today.isoformat()
    now = f"{today.isoformat()}T12:00:00+00:00"
    open_ids = [c.current_finding_id for c in comparisons if c.current_finding_id and c.status in OPEN_STATUSES]
    by_prior = {c.current_finding_id: c for c in comparisons if c.current_finding_id}
    # critical findings
    for n, fid in enumerate([i for i in open_ids if is_possible_critical(findings[i])], start=1):
        f = findings[fid]
        loc = f"{f.component} / {f.element} ({_page(f)})"
        drafts.append(Draft(
            f"DRAFT-CDL-{bridge.bdept}-{n}", DraftKind.CRITICAL_DEFICIENCY_LOG, bridge.structure_number,
            f"Critical deficiency log: {f.element}", [fid],
            fields={"bridge": f"{bridge.bdept} (BIN {bridge.bin})", "structure_number": bridge.structure_number,
                    "owner": bridge.owner, "facility": bridge.facility_carried, "feature": bridge.feature_intersected,
                    "date_of_finding": f.report_id.rsplit("_", 1)[-1], "deficiency": f.description, "location": loc,
                    "classification": None, "classification_options": ["C-S (Critical-Structural)", "C-H (Critical-Hazard)"],
                    "recommended_immediate_actions": None},
            body_markdown=(
                f"# Critical Deficiency Activity Log\n\n"
                f"{_bridge_line(bridge)}\n\n"
                "## The finding\n\n"
                "| | |\n|---|---|\n"
                f"| Bridge | {bridge.bdept} (BIN {bridge.bin}) |\n| Owner | {bridge.owner} |\n"
                f"| Date of finding | {_d(f.report_id.rsplit('_', 1)[-1])} |\n| Location | {loc} |\n"
                f"| Severity / urgency | {f.severity.value if f.severity else '?'} / {f.urgency.value if f.urgency else '?'} |\n\n"
                f"> {f.description}\n\n"
                "## Engineer to complete\n\n"
                "- [ ] Classification: C-S (Critical-Structural) or C-H (Critical-Hazard)\n"
                "- [ ] Immediate actions taken or recommended: ____\n\n"
                "## Notification chain\n\n"
                "Record the date and time of each call.\n\n"
                "1. Team Leader → District Bridge Inspection Engineer: ____\n"
                "2. District Bridge Inspection Engineer → District Bridge Engineer and Area Engineer: ____\n"
                "3. Area Engineer → Bridge Inspection Engineer: ____\n"
                "4. Bridge Inspection Engineer → State Bridge Engineer and FHWA: ____\n\n"
                "*Submit on the official Attachment 4-13 form (MassDOT Bridge Inspection Handbook, ch. 4, s. 4.7).*"),
            created_at=now))
        nhs = ("This bridge is on the National Highway System. If the finding warrants closure, or involves a "
               "fracture-critical member rated 3 or less, FHWA must be notified within 24 hours "
               "(23 CFR 650.313(q)(2)(i)). Engineer to confirm.\n\n") if bridge.nhs else ""
        drafts.append(Draft(
            f"DRAFT-FHWA-{bridge.bdept}-{n}", DraftKind.FHWA_STATUS_REPORT, bridge.structure_number,
            f"FHWA status report: {f.element}", [fid],
            fields={"owner": bridge.owner, "nbi_structure_number": bridge.structure_number,
                    "date_of_finding": f.report_id.rsplit("_", 1)[-1], "description": f.description, "photos": None,
                    "corrective_actions": None, "status": "Active", "estimated_completion_date": None,
                    "completion_date": None, "nhs": bridge.nhs},
            body_markdown=(
                "# Critical Finding Status Report\n\n"
                f"{_bridge_line(bridge)}\n\n"
                + (f"> {nhs.strip()}\n\n" if nhs else "")
                + "## Report fields (23 CFR 650.313(q)(2)(ii))\n\n"
                "| | |\n|---|---|\n"
                f"| Owner | {bridge.owner} |\n| NBI structure number | {bridge.structure_number} |\n"
                f"| Date of finding | {_d(f.report_id.rsplit('_', 1)[-1])} |\n| Description | {f.description} |\n"
                "| Photos | Not in the dataset |\n| Status | Active |\n\n"
                "## Engineer to complete\n\n"
                "- [ ] Corrective actions (completed, temporary, planned): ____\n"
                "- [ ] Estimated completion date: ____\n"
                "- [ ] Completion date: ____"),
            created_at=now))
    # follow-up notices: serious findings from the previous report that are still there
    if prior:
        prior_by_id = {f.finding_id: f for f in prior.findings}
        for fid in open_ids:
            c = by_prior.get(fid)
            pf = prior_by_id.get(c.prior_finding_id) if c and c.prior_finding_id else None
            if pf and (pf.severity == Severity.CRITICAL or (pf.urgency and pf.urgency.rank >= Urgency.ASAP.rank)):
                drafts.append(Draft(
                    f"DRAFT-FUP-{bridge.bdept}-{pf.item_no}", DraftKind.FOLLOW_UP_NOTICE, bridge.structure_number,
                    f"Follow-up notice: {pf.element}", [fid],
                    fields={"first_reported": prior.inspection_date, "still_reported": current.inspection_date,
                            "deficiency": pf.description},
                    body_markdown=(
                        "# Follow-Up Deficiency Notice\n\n"
                        f"{_bridge_line(bridge)}\n\n"
                        "## Still not corrected\n\n"
                        f"> {pf.description}\n\n"
                        "| | |\n|---|---|\n"
                        f"| Part of bridge | {pf.element} |\n"
                        f"| First reported | {_d(prior.inspection_date)} ({pf.urgency.value if pf.urgency else 'no urgency given'}) |\n"
                        f"| Still reported | {_d(current.inspection_date)} |\n"
                        f"| Repair records | {c.work_order_note or 'Not checked'} |\n\n"
                        "*Repeat this notice while the deficiency is uncorrected (MassDOT handbook ch. 4, s. 4.7.3).*"),
                    created_at=now))
    # work orders, grouped by work type, for open findings that are Prioritize or worse, or Moderate or worse
    groups: Dict[str, List[str]] = {}
    for fid in open_ids:
        f = findings[fid]
        wt = work_types.get(fid)
        serious = (f.urgency and f.urgency.rank >= Urgency.PRIORITIZE.rank) or (f.severity and f.severity.rank >= Severity.MODERATE.rank)
        if wt and serious:
            groups.setdefault(wt, []).append(fid)
    for n, (wt, fids) in enumerate(groups.items(), start=1):
        cm = crew.get(fids[0])
        lines = []
        for fid in fids:
            f, c = findings[fid], by_prior.get(fid)
            hist = ""
            if c and c.status in (FindingStatus.REPEATED_NOT_DONE, FindingStatus.REPEATED_WORK_LOGGED, FindingStatus.WORSENED):
                hist = f" Also reported on {_d(prior.inspection_date) if prior else 'the previous inspection'}."
            qty = f" · {f.qty:g} {f.qty_unit}" if f.qty is not None else ""
            lines.append(f"- **{f.element}**: {f.description}{qty} *({_page(f)}).{hist}*")
        price = prices.get(fids[0])
        drafts.append(Draft(
            f"DRAFT-WO-{bridge.bdept}-{n}", DraftKind.WORK_ORDER, bridge.structure_number, f"Work order: {wt}", fids,
            fields={"WORK_ORDER_ID": f"DRAFT-WO-{bridge.bdept}-{n}", "STRUCTURE_NUMBER_008": bridge.structure_number,
                    "BDEPT": bridge.bdept, "TOWN": bridge.town, "DATE_OPENED": today.isoformat(), "WORK_TYPE": wt,
                    "CATEGORY": "Repair", "CREW": cm.crew if cm else None, "EST_HOURS": est_hours.get(wt),
                    "STATUS": "Draft, awaiting approval"},
            body_markdown=(
                f"# Work Order: {wt.replace(' (contract)', '')}\n\n"
                f"{_bridge_line(bridge)}\n\n"
                "## Work to do\n\n" + "\n".join(lines) + "\n\n"
                "## Crew and timing\n\n"
                "| | |\n|---|---|\n"
                f"| Crew | {cm.crew if cm and cm.crew else 'Not assigned'}{' (contractor)' if cm and cm.contractor_needed else ''} |\n"
                f"| Earliest start | {_d(cm.earliest_start) if cm and cm.earliest_start else 'Not set'} |\n"
                + (f"| Estimated hours | {est_hours.get(wt)} (median of past work orders) |\n" if est_hours.get(wt) else "")
                + (f"| Planning price | {price.plain_text} |\n" if price and price.plain_text else "")
                + ("\n" + "\n".join(f"> {b}" for b in cm.blockers) if cm and cm.blockers else "")),
            created_at=now))
    return drafts


def attention_for(flags: List[Flag], comparisons: List[Comparison], findings: Dict[str, Finding]) -> Attention:
    if any(fl.code == FlagCode.POSSIBLE_CRITICAL_FINDING for fl in flags):
        return Attention.POSSIBLE_CRITICAL
    statuses = {c.status for c in comparisons}
    if FindingStatus.WORSENED in statuses:
        return Attention.WORSENED
    if statuses & {FindingStatus.REPEATED_NOT_DONE, FindingStatus.REPEATED_WORK_LOGGED}:
        return Attention.NOT_DONE
    if any(c.current_finding_id and c.status in (FindingStatus.NEW, FindingStatus.NO_PRIOR_REPORT)
           and (findings[c.current_finding_id].urgency or Urgency.SCHEDULE).rank >= Urgency.PRIORITIZE.rank for c in comparisons):
        return Attention.NEW
    return Attention.NONE


def next_steps_for(bridge: Bridge, current: Report, prior: Optional[Report], findings: Dict[str, Finding],
                   comparisons: List[Comparison], work_types: Dict[str, Optional[str]], crew: Dict[str, CrewMatch],
                   funding: FundingMatch, drafts: List[Draft], flags: List[Flag]) -> List[NextStep]:
    steps: List[NextStep] = []
    by_finding: Dict[str, List[str]] = {}
    for d in drafts:
        for fid in d.finding_ids:
            by_finding.setdefault(fid, []).append(d.draft_id)
    crit = [fl for fl in flags if fl.code == FlagCode.POSSIBLE_CRITICAL_FINDING and fl.finding_id]
    if crit:
        f = findings[crit[0].finding_id]
        mismatch = next((fl for fl in flags if fl.finding_id == f.finding_id and fl.code == FlagCode.RATING_FINDING_MISMATCH), None)
        reason = f"The {f.report_id.rsplit('_', 1)[-1]} report says \"{_short(f.description, 70)}\"."
        if mismatch:
            reason += " " + mismatch.plain_text.replace(" Check the rating.", "")
        drafts_for = [d for d in by_finding.get(f.finding_id, []) if "CDL" in d or "FHWA" in d]
        steps.append(NextStep(len(steps) + 1, f"Call the District Bridge Inspection Engineer about the {f.element.lower() if f.element else 'finding'} today.",
                              reason, [f.finding_id], drafts_for, [f.source] if f.source else []))
    # repeated / worsened, most urgent first
    repeated = [c for c in comparisons if c.current_finding_id and c.status in
                (FindingStatus.WORSENED, FindingStatus.REPEATED_NOT_DONE, FindingStatus.REPEATED_WORK_LOGGED)]
    repeated.sort(key=lambda c: (-(findings[c.current_finding_id].urgency or Urgency.SCHEDULE).rank,
                                 -(findings[c.current_finding_id].severity or Severity.MINOR).rank))
    seen_wt = set()
    for c in repeated:
        if len(steps) >= 2:
            break
        f = findings[c.current_finding_id]
        wt = work_types.get(f.finding_id)
        if not wt or wt in seen_wt:
            continue
        seen_wt.add(wt)
        cm = crew.get(f.finding_id)
        who = (f"contractor {cm.crew}" if cm and cm.contractor_needed else (cm.crew if cm and cm.crew else "a crew")) if cm else "a crew"
        verb = "Book"
        when = f" (earliest {cm.earliest_start})" if cm and cm.earliest_start else ""
        if c.status == FindingStatus.WORSENED:
            reason = f"{f.element}: worse since {prior.inspection_date if prior else 'last time'} ({'; '.join(c.change_notes)})."
        elif c.status == FindingStatus.REPEATED_WORK_LOGGED:
            reason = f"{f.element}: work was logged after {prior.inspection_date if prior else 'the last inspection'}, but it is reported again."
        else:
            reason = f"{f.element}: reported on {prior.inspection_date if prior else '?'} and again on {current.inspection_date}, with no repair in between."
        steps.append(NextStep(len(steps) + 1, f"{verb} {who} for {wt.replace(' (contract)', '').lower()}{when}.", reason,
                              [f.finding_id], [d for d in by_finding.get(f.finding_id, []) if "WO" in d],
                              [f.source] if f.source else []))
    # new open items if room remains
    if len(steps) < 2:
        new = [c for c in comparisons if c.current_finding_id and c.status in (FindingStatus.NEW, FindingStatus.NO_PRIOR_REPORT)
               and not is_possible_critical(findings[c.current_finding_id])]
        new.sort(key=lambda c: -(findings[c.current_finding_id].urgency or Urgency.SCHEDULE).rank)
        for c in new[:1]:
            f = findings[c.current_finding_id]
            wt = work_types.get(f.finding_id)
            cm = crew.get(f.finding_id)
            if not wt:
                continue
            who = (f"contractor {cm.crew}" if cm.contractor_needed else cm.crew) if cm and cm.crew else "a crew"
            steps.append(NextStep(len(steps) + 1, f"Schedule {who} for {wt.replace(' (contract)', '').lower()}.",
                                  f"{f.element}: {_short(f.description, 60)} ({f.urgency.value if f.urgency else ''}).",
                                  [f.finding_id], [d for d in by_finding.get(f.finding_id, []) if "WO" in d],
                                  [f.source] if f.source else []))
    # funding
    stip_ref = SourceRef(SourceLabel.REAL, "https://www.mass.gov/doc/ffy-2026-2030-stip-investments-report-highway-as-of-832026/download",
                         note="STIP Investments Report, Revision 10")
    needs_capital = any(work_types.get(c.current_finding_id or "", "") and "(contract)" in (work_types.get(c.current_finding_id or "") or "")
                        for c in comparisons if c.status in OPEN_STATUSES) or (bridge.condition and bridge.condition.value == "P")
    if funding.match_type == FundingMatchType.NAMED:
        p = funding.projects[0]
        steps.append(NextStep(len(steps) + 1, f"Confirm STIP project {p.project_id} covers these repairs.",
                              _short(p.description, 110) or "", [], [], [stip_ref]))
    elif funding.match_type == FundingMatchType.POSSIBLY_RELATED:
        p = funding.projects[0]
        steps.append(NextStep(len(steps) + 1, f"Check whether STIP project {p.project_id} covers this bridge.",
                              f"Not named, but same town and route: {_short(p.description, 90)}", [], [], [stip_ref]))
    elif needs_capital:
        steps.append(NextStep(len(steps) + 1, "Ask the capital program office about funding.",
                              f"No project in the 2026-2030 STIP names {bridge.bdept}.", [], [], [stip_ref]))
    return steps[:3]
