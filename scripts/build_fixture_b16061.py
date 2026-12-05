# pyright: basic, reportArgumentType=false, reportOptionalOperand=false, reportOperatorIssue=false
"""Build data/fixtures/B-16-061.json: one complete BridgeView that follows the contract.

Why: lets one person build the dashboard while the other builds the parser and
the comparison logic. Everything comes from the organizer files, except the
report findings, which were transcribed by hand from the two PDFs (the parser
does not exist yet). Re-run after changing models.py:

    python scripts/build_fixture_b16061.py --data-dir data/raw/grokathon/data/bridges

The --data-dir folder must contain DERIVED_bridges.csv, DERIVED_rating_history.csv,
SIMULATED_work_orders.csv, SIMULATED_crews_calendar.csv and DERIVED_unit_costs.csv.
"""

from __future__ import annotations

import argparse
import csv
import statistics
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from followthrough.models import (  # noqa: E402
    Attention, Bridge, BridgeView, Comparison, Condition, Crew, CrewMatch, DashboardSummary, Dataset, Draft,
    DraftKind, ExtractionCheck, Finding, FindingStatus, Flag, FlagCode, FundingMatch, FundingMatchType,
    InspectionType, NextStep, ParseMethod, PayItem, PriceEstimate, RatingHistoryPoint, Ratings, Report, Severity,
    SourceLabel, SourceRef, Urgency, WorkOrder, dump_json, rating_int,
)
from followthrough.nbi import (  # noqa: E402
    COMPONENT_TO_RATING_FIELD, OWNER_NAMES, bdept_from_structure_number, bin_from_structure_number, nbi_coord,
)

SN = "B160614RMDOTNBI"
TODAY = date(2026, 12, 5)
ORG = "data/bridges"  # path prefix inside the organizer repo (Enlaye/Grokathon)
CUR_ID = "B-16-061_4RM_Boston_routine_2024-03-20"
PRI_ID = "B-16-061_4RM_Boston_routine_2022-04-20"
CUR_FILE = f"{ORG}/docs/SIMULATED_inspection_reports/{CUR_ID}.pdf"
PRI_FILE = f"{ORG}/docs/SIMULATED_inspection_reports_prior/{PRI_ID}.pdf"
STIP_URL = "https://www.mass.gov/doc/ffy-2026-2030-stip-investments-report-highway-as-of-832026/download"


def num(value, cast=float):
    try:
        return cast(str(value).strip()) if str(value).strip() not in ("", "N") else None
    except ValueError:
        return None


def read_csv(path: Path):
    with path.open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def ratings_from_row(r) -> Ratings:
    return Ratings(r["DECK_COND_058"] or None, r["SUPERSTRUCTURE_COND_059"] or None, r["SUBSTRUCTURE_COND_060"] or None,
                   r["CHANNEL_COND_061"] or None, r["CULVERT_COND_062"] or None)


def finding(report_id, file, item, component, element, desc, qty, unit, sev, urg, rec=None) -> Finding:
    return Finding(
        finding_id=f"{report_id}#{item}", report_id=report_id, item_no=item, component=component, element=element,
        description=desc, qty=qty, qty_unit=unit, severity=Severity(sev), urgency=Urgency(urg),
        recommendation_text=rec,
        source=SourceRef(SourceLabel.SIMULATED, file, page=1, quote=desc, note="Transcribed by hand for the fixture"),
    )


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default="data/raw/grokathon/data/bridges")
    ap.add_argument("--out", default="data/fixtures/B-16-061.json")
    args = ap.parse_args()
    d = Path(args.data_dir)

    # ---------------- bridge (REAL NBI 2025) ----------------
    row = next(r for r in read_csv(d / "DERIVED_bridges.csv") if r["STRUCTURE_NUMBER_008"] == SN)
    bridge = Bridge(
        structure_number=SN, bdept=bdept_from_structure_number(SN), bin=bin_from_structure_number(SN),
        town=row["TOWN"], facility_carried=" ".join(row["FACILITY_CARRIED_007"].split()),
        feature_intersected=" ".join(row["FEATURES_DESC_006A"].split()), district=row["HIGHWAY_DISTRICT_002"],
        owner_code=row["OWNER_022"], owner=OWNER_NAMES.get(row["OWNER_022"]), nhs=row["HIGHWAY_SYSTEM_104"] == "1",
        adt=num(row["ADT_029"], int), adt_year=num(row["YEAR_ADT_030"], int), pct_trucks=num(row["PERCENT_ADT_TRUCK_109"]),
        detour_km=num(row["DETOUR_KILOS_019"]), year_built=num(row["YEAR_BUILT_027"], int),
        year_reconstructed=(num(row["YEAR_RECONSTRUCTED_106"], int) or None),
        structure_type="Steel Stringer/multi-beam or girder (as printed on the report)",
        condition=Condition(row["BRIDGE_CONDITION"]), ratings=ratings_from_row(row),
        lowest_rating=num(row["LOWEST_RATING"], int), deck_area=num(row["DECK_AREA"]),
        scour_code=row["SCOUR_CRITICAL_113"], status_item41=row["OPEN_CLOSED_POSTED_041"],
        inspect_freq_months=num(row["INSPECT_FREQ_MONTHS_091"], int), fracture_critical_code=row["FRACTURE_092A"],
        lat=nbi_coord(row["LAT_016"], longitude=False), lon=nbi_coord(row["LONG_017"], longitude=True),
        cluster=row["CLUSTER"], source=SourceRef(SourceLabel.DERIVED, f"{ORG}/DERIVED_bridges.csv", row_id=SN),
    )

    # ---------------- rating history (DERIVED) ----------------
    history = []
    for r in read_csv(d / "DERIVED_rating_history.csv"):
        if r["CURRENT_STRUCTURE_NUMBER_008"] == SN:
            cond = r.get("BRIDGE_CONDITION") or None
            history.append(RatingHistoryPoint(
                nbi_year=int(r["NBI_YEAR"]), ratings=ratings_from_row(r), condition=Condition(cond) if cond else None,
                source=SourceRef(SourceLabel.DERIVED, f"{ORG}/DERIVED_rating_history.csv", row_id=f"{SN}:{r['NBI_YEAR']}"),
            ))
    history.sort(key=lambda h: h.nbi_year)

    # ---------------- reports (SIMULATED; transcribed from the PDFs) ----------------
    rec_fascia = ("ASAP: address beams/girders - Fascia beam 1: 100% section loss of bottom flange over 3 ft near "
                  "south bearing; web perforated. Load path compromised.")
    prior = Report(
        report_id=PRI_ID, structure_number=SN, bdept="B-16-061", bin="4RM", town="Boston",
        inspection_type=InspectionType.ROUTINE, inspection_date="2022-04-20",
        ratings=Ratings("6", "5", "6", "N", "N"),
        findings=[
            finding(PRI_ID, PRI_FILE, 1, "DECK", "Railing", "Railing posts loose; section collision-damaged", 596, "LF", "Minor", "Schedule"),
            finding(PRI_ID, PRI_FILE, 2, "SUPER", "Beams/girders", "Section loss on bottom flanges near bearings", 5, "EA", "Moderate", "Prioritize"),
            finding(PRI_ID, PRI_FILE, 3, "SUPER", "Beams/girders", "Paint system failed; active corrosion at fascia beams", 27, "LF", "Moderate", "Prioritize"),
        ],
        recommendations=["Continue inspections at the current frequency of 24 months."],
        team_roles=["Team leader", "Inspector (P.E.)"], page_count=4, parse_method=ParseMethod.MANUAL, parse_complete=True,
        source=SourceRef(SourceLabel.SIMULATED, PRI_FILE),
    )
    current = Report(
        report_id=CUR_ID, structure_number=SN, bdept="B-16-061", bin="4RM", town="Boston",
        inspection_type=InspectionType.ROUTINE, inspection_date="2024-03-20",
        ratings=Ratings("6", "5", "6", "N", "N"),
        findings=[
            finding(CUR_ID, CUR_FILE, 1, "DECK", "Railing", "Railing posts loose; section collision-damaged", 596, "LF", "Minor", "Schedule"),
            finding(CUR_ID, CUR_FILE, 2, "SUPER", "Beams/girders", "Section loss on bottom flanges near bearings", 5, "EA", "Moderate", "Prioritize"),
            finding(CUR_ID, CUR_FILE, 3, "SUPER", "Beams/girders", "Paint system failed; active corrosion at fascia beams", 27, "LF", "Moderate", "Prioritize"),
            finding(CUR_ID, CUR_FILE, 4, "SUB", "Abutments", "Vertical cracks with efflorescence at abutment stem", 243, "LF", "Minor", "Schedule"),
            finding(CUR_ID, CUR_FILE, 5, "SUPER", "Beams/girders",
                    "Fascia beam 1: 100% section loss of bottom flange over 3 ft near south bearing; web perforated. "
                    "Load path compromised.", 1, "EA", "Critical", "ASAP", rec=rec_fascia),
        ],
        recommendations=[rec_fascia, "Continue inspections at the current frequency of 24 months."],
        team_roles=["Team leader", "Inspector (P.E.)"], page_count=5, parse_method=ParseMethod.MANUAL, parse_complete=True,
        source=SourceRef(SourceLabel.SIMULATED, CUR_FILE),
    )
    f = {x.item_no: x for x in current.findings}
    p = {x.item_no: x for x in prior.findings}

    # ---------------- work orders (SIMULATED) ----------------
    all_wo = read_csv(d / "SIMULATED_work_orders.csv")
    wos = [WorkOrder(
        work_order_id=r["WORK_ORDER_ID"], structure_number=r["STRUCTURE_NUMBER_008"], bdept=r["BDEPT"], town=r["TOWN"],
        date_opened=r["DATE_OPENED"], work_type=r["WORK_TYPE"], category=r["CATEGORY"], crew=r["CREW"],
        est_hours=num(r["EST_HOURS"]), status=r["STATUS"], date_closed=r["DATE_CLOSED"] or None,
        actual_hours=num(r["ACTUAL_HOURS"]),
        source=SourceRef(SourceLabel.SIMULATED, f"{ORG}/SIMULATED_work_orders.csv", row_id=r["WORK_ORDER_ID"]),
    ) for r in all_wo if r["STRUCTURE_NUMBER_008"] == SN]
    wos.sort(key=lambda w: w.date_opened or "", reverse=True)
    window = [w for w in wos if prior.inspection_date <= (w.date_opened or "") <= current.inspection_date]

    def in_window(work_type):
        return [w for w in window if w.work_type == work_type]

    def median_hours(work_type):
        hours = [float(r["ACTUAL_HOURS"]) for r in all_wo if r["WORK_TYPE"] == work_type and r["ACTUAL_HOURS"]]
        return (round(statistics.median(hours), 1) if hours else None), len(hours)

    rail_wo = in_window("Repair guardrail / bridge railing after collision")
    paint_wo = in_window("Spot-paint corroded steel")
    shoring_wo = in_window("Emergency shoring / temporary repair")
    window_note = f"between {prior.inspection_date} and {current.inspection_date}"

    comparisons = [
        Comparison(
            status=FindingStatus.REPEATED_WORK_LOGGED if rail_wo else FindingStatus.REPEATED_NOT_DONE,
            current_finding_id=f[1].finding_id, prior_finding_id=p[1].finding_id, similarity=100.0,
            change_notes=["Same description, quantity and severity as 2022."],
            matched_work_order_ids=[w.work_order_id for w in rail_wo],
            work_order_note=(f"Railing repair work order(s) closed {window_note}, but the finding is still in the 2024 report."
                             if rail_wo else f"No railing work order {window_note}."),
        ),
        Comparison(
            status=FindingStatus.REPEATED_NOT_DONE, current_finding_id=f[2].finding_id, prior_finding_id=p[2].finding_id,
            similarity=100.0, change_notes=["Same description, quantity and severity as 2022."],
            matched_work_order_ids=[],
            work_order_note=(f"No structural steel repair work order {window_note}."
                             + (f" An emergency shoring order ({', '.join(w.work_order_id for w in shoring_wo)}) was logged; "
                                "an engineer should check whether it relates to this girder." if shoring_wo else "")),
        ),
        Comparison(
            status=FindingStatus.REPEATED_WORK_LOGGED if paint_wo else FindingStatus.REPEATED_NOT_DONE,
            current_finding_id=f[3].finding_id, prior_finding_id=p[3].finding_id, similarity=100.0,
            change_notes=["Same description, quantity and severity as 2022."],
            matched_work_order_ids=[w.work_order_id for w in paint_wo],
            work_order_note=(f"Spot-painting work order(s) {window_note}." if paint_wo
                             else f"No spot-painting work order {window_note}."),
        ),
        Comparison(status=FindingStatus.NEW, current_finding_id=f[4].finding_id, change_notes=["Not in the 2022 report."]),
        Comparison(status=FindingStatus.NEW, current_finding_id=f[5].finding_id,
                   change_notes=["Not in the 2022 report. Severity Critical."]),
    ]

    # ---------------- flags ----------------
    ev5 = [f[5].source]
    flags = [
        Flag(FlagCode.POSSIBLE_CRITICAL_FINDING,
             "The 2024 report says 'load path compromised' for fascia beam 1. An engineer should decide whether this is a "
             "Critical-Structural deficiency.", f[5].finding_id, ev5),
        Flag(FlagCode.RATING_FINDING_MISMATCH,
             "The report rates the superstructure 5 (Fair) but lists a Critical finding in it. Check the rating.",
             f[5].finding_id, ev5),
        Flag(FlagCode.CRITICAL_NOT_IMMEDIATE,
             "The finding is marked Critical but its urgency is ASAP. The MassDOT handbook says critical structural and "
             "critical hazard deficiencies need Immediate action.", f[5].finding_id,
             ev5 + [SourceRef(SourceLabel.REAL, f"{ORG}/rules/PUBLIC_massdot_inspection_handbook/bih_chapter4.pdf",
                              note="Section 4.5.8 and urgency code definitions")]),
        Flag(FlagCode.NO_RULE_FOR_FINDING, "No repair rule yet for abutment cracks, so there is no price or crew suggestion.",
             f[4].finding_id),
    ]
    if rail_wo:
        flags.append(Flag(FlagCode.WORK_DONE_PROBLEM_PERSISTS,
                          "Railing was repaired after the 2022 inspection, but loose, collision-damaged railing is reported again in 2024.",
                          f[1].finding_id, [w.source for w in rail_wo] + [f[1].source]))

    # ---------------- prices (REAL bid prices) ----------------
    pay_rows = read_csv(d / "DERIVED_unit_costs.csv")

    def price(finding_obj, work_type, item_nos, basis):
        rows = [r for r in pay_rows if r["item_no"].strip().rstrip(".") in item_nos]
        vals = [num(r[k]) for r in rows for k in ("office_estimate_unit", "low_bid_unit", "avg_other_bids_unit")]
        vals = [v for v in vals if v is not None]
        units = sorted({r["unit"] for r in rows})
        unit = units[0] if len(units) == 1 else None
        lo, hi = (min(vals), max(vals)) if vals else (None, None)
        conv = {("LF", "FT"): 1.0, ("FT", "FT"): 1.0, ("SF", "SY"): 1 / 9}.get((finding_obj.qty_unit, unit))
        qty = round(finding_obj.qty * conv, 2) if conv and finding_obj.qty is not None else None
        pe = PriceEstimate(
            finding_id=finding_obj.finding_id, work_type=work_type, pay_item_nos=sorted({r["item_no"] for r in rows}),
            pay_item_descriptions=sorted({r["item_description"] for r in rows}), unit=unit,
            unit_price_low=lo, unit_price_high=hi, qty_used=qty,
            total_low=round(lo * qty, 2) if (qty is not None and lo is not None) else None,
            total_high=round(hi * qty, 2) if (qty is not None and hi is not None) else None,
            basis_note=basis,
            sources=[SourceRef(SourceLabel.DERIVED, f"{ORG}/DERIVED_unit_costs.csv", row_id=r["item_no"],
                               note=r["source_pdf"]) for r in rows],
        )
        if lo is None:
            pe.plain_text = "No comparable unit-priced pay item in the dataset."
        else:
            pe.plain_text = f"About ${lo:,.0f} to ${hi:,.0f} per {unit} (MassDOT 2026 bids, items {', '.join(pe.pay_item_nos)})."
            if pe.total_low is not None:
                pe.plain_text += f" For {qty:g} {unit}: about ${pe.total_low:,.0f} to ${pe.total_high:,.0f}. Planning-level, not an estimate."
            else:
                pe.plain_text += f" The report counts this in {finding_obj.qty_unit}, so no total. Planning-level, not an estimate."
        return pe

    steel_basis = "Unit price only: the report counts members (EA), the pay items are priced per pound."
    prices = [
        price(f[1], "Repair guardrail / bridge railing after collision", {"620.13"},
              "Closest unit-priced item is roadside guardrail TL-3; bridge railing repair may cost differently."),
        price(f[2], "Structural steel repair (contract)", {"107.97", "960.904"}, steel_basis),
        price(f[3], "Spot-paint corroded steel", set(),
              "The only painting item in the dataset (961.201) is a lump sum for a whole bridge, so it is not used."),
        price(f[5], "Structural steel repair (contract)", {"107.97", "960.904"}, steel_basis),
    ]

    # ---------------- crews (SIMULATED) ----------------
    crews = []
    for r in read_csv(d / "SIMULATED_crews_calendar.csv"):
        crews.append(Crew(
            crew=r["CREW"], district=r["DISTRICT"], crew_size=num(r["CREW_SIZE"], int),
            hours_per_week=num(r["HOURS_PER_WEEK_AVAILABLE"]),
            can_do=[s.strip() for s in r["CAN_DO"].split(",") if s.strip()],
            cannot_do=[s.strip() for s in r["CANNOT_DO"].split(",") if s.strip()],
            winter_restriction=r["WINTER_RESTRICTION"] or None, booked_through=r["BOOKED_THROUGH"] or None,
            is_contractor="CONTRACTOR" in r["CREW"],
            source=SourceRef(SourceLabel.SIMULATED, f"{ORG}/SIMULATED_crews_calendar.csv", row_id=r["CREW"]),
        ))
    d6 = [c for c in crews if c.crew.startswith("D6-")]
    contractor = next(c for c in d6 if c.is_contractor)

    def next_day(iso):
        return (date.fromisoformat(iso) + timedelta(days=1)).isoformat()

    def earliest(c):
        return max(TODAY.isoformat(), next_day(c.booked_through)) if c.booked_through else TODAY.isoformat()

    state_railing = sorted([c for c in d6 if not c.is_contractor and any("railing" in s.lower() for s in c.can_do)],
                           key=lambda c: (-(c.hours_per_week or 0), c.crew))
    rail_crew = state_railing[0]
    rail_h, rail_n = median_hours("Repair guardrail / bridge railing after collision")
    paint_h, paint_n = median_hours("Spot-paint corroded steel")
    paint_crews = sorted({r["CREW"] for r in all_wo if r["WORK_TYPE"] == "Spot-paint corroded steel" and r["CREW"].startswith("D6-")})
    paint_crew = next((c for c in d6 if c.crew in paint_crews and not c.is_contractor), None)

    steel_blockers = ["State crews cannot do structural steel repair (contract required).",
                      f"Contractor booked through {contractor.booked_through}.",
                      "Emergency work can override the booking calendar; the engineer decides."]
    crew_matches = [
        CrewMatch(f[1].finding_id, "Repair guardrail / bridge railing after collision", rail_crew.crew, False,
                  earliest(rail_crew), [f"Booked through {rail_crew.booked_through}."], rail_h, rail_n,
                  plain_text=f"{rail_crew.crew} can do railing work. Earliest start {earliest(rail_crew)}."),
        CrewMatch(f[2].finding_id, "Structural steel repair (contract)", contractor.crew, True, earliest(contractor),
                  steel_blockers, None, 0,
                  plain_text=f"Needs a contractor ({contractor.crew}). Earliest start {earliest(contractor)}."),
        CrewMatch(f[3].finding_id, "Spot-paint corroded steel", paint_crew.crew if paint_crew else None, False,
                  earliest(paint_crew) if paint_crew else None,
                  (["No crew lists painting in CAN_DO; suggestion based on past spot-paint work orders."]
                   + ([f"Booked through {paint_crew.booked_through}."] if paint_crew else [])),
                  paint_h, paint_n,
                  plain_text=(f"{paint_crew.crew} has done spot-painting before. Earliest start {earliest(paint_crew)}."
                              if paint_crew else "No crew found for spot-painting.")),
        CrewMatch(f[5].finding_id, "Structural steel repair (contract)", contractor.crew, True, earliest(contractor),
                  steel_blockers, None, 0,
                  plain_text=f"Needs a contractor ({contractor.crew}). Earliest start {earliest(contractor)}, unless handled as emergency work."),
    ]

    # ---------------- funding (REAL STIP) ----------------
    funding = FundingMatch(
        FundingMatchType.NONE, [],
        plain_text="No project in the 2026-2030 STIP names B-16-061.",
        extra={"checked_against": STIP_URL, "stip_revision": "Revision 10, as of 2026-08-03",
               "note": "Other Boston projects on I-90 in the STIP (613124, 613125) name different bridges (B-16-054, B-16-051)."},
    )

    # ---------------- drafts ----------------
    now = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc).isoformat()
    header = "DRAFT prepared by Follow-Through for engineer review. Not sent. AI-assisted: no (template)."
    drafts = [
        Draft(
            "DRAFT-CDL-1", DraftKind.CRITICAL_DEFICIENCY_LOG, SN, "Critical Deficiency Activity Log: B-16-061 fascia beam 1",
            [f[5].finding_id],
            fields={"bridge": "B-16-061 (BIN 4RM)", "structure_number": SN, "owner": bridge.owner,
                    "facility": bridge.facility_carried, "feature": bridge.feature_intersected,
                    "date_of_finding": current.inspection_date, "deficiency": f[5].description,
                    "location": "Superstructure, fascia beam 1, near south bearing (report page 1, item 5)",
                    "classification": None, "classification_options": ["C-S (Critical-Structural)", "C-H (Critical-Hazard)"],
                    "recommended_immediate_actions": None,
                    "notification_chain": ["Team Leader -> DBIE", "DBIE -> District Bridge Engineer and Area Engineer",
                                           "Area Engineer -> Bridge Inspection Engineer",
                                           "Bridge Inspection Engineer -> State Bridge Engineer and FHWA"]},
            body_markdown=(f"{header}\n\n**Bridge:** B-16-061, {bridge.facility_carried} over {bridge.feature_intersected}, Boston\n\n"
                           f"**Date of finding:** {current.inspection_date}\n\n**Deficiency:** {f[5].description}\n\n"
                           "**Classification:** to be selected by the engineer (C-S or C-H)\n\n"
                           "Use the official Attachment 4-13 form for submission (MassDOT Bridge Inspection Handbook, ch. 4, s. 4.7)."),
            created_at=now,
        ),
        Draft(
            "DRAFT-FHWA-1", DraftKind.FHWA_STATUS_REPORT, SN, "FHWA critical finding status report: B-16-061", [f[5].finding_id],
            fields={"owner": bridge.owner, "nbi_structure_number": SN, "date_of_finding": current.inspection_date,
                    "description": f[5].description, "photos": None, "corrective_actions": None,
                    "status": "Active", "estimated_completion_date": None, "completion_date": None,
                    "nhs": bridge.nhs},
            body_markdown=(f"{header}\n\n23 CFR 650.313(q)(2)(ii) monthly status report fields. "
                           "This bridge is on the NHS: if the finding warrants closure, or involves a fracture-critical member "
                           "rated 3 or less, FHWA must be notified within 24 hours (650.313(q)(2)(i)). Engineer to confirm."),
            created_at=now,
        ),
        Draft(
            "DRAFT-WO-1", DraftKind.WORK_ORDER, SN, "Work order: structural steel repair, contract required",
            [f[5].finding_id, f[2].finding_id],
            fields={"WORK_ORDER_ID": "DRAFT-WO-1", "STRUCTURE_NUMBER_008": SN, "BDEPT": "B-16-061", "TOWN": "Boston",
                    "DATE_OPENED": TODAY.isoformat(), "WORK_TYPE": "Structural steel repair (contract)",
                    "CATEGORY": "Repair", "CREW": contractor.crew, "EST_HOURS": None, "STATUS": "Draft, awaiting approval"},
            body_markdown=(f"{header}\n\nRepair fascia beam 1 bottom flange and web (report 2024-03-20, page 1, item 5) and "
                           "the bottom-flange section loss near the bearings first reported in 2022 (item 2). "
                           "State crews cannot do structural steel repair, so this goes to the district contractor. "
                           "Note: 'Structural steel repair (contract)' is not in the existing WORK_TYPE list."),
            created_at=now,
        ),
        Draft(
            "DRAFT-WO-2", DraftKind.WORK_ORDER, SN, "Work order: railing repair", [f[1].finding_id],
            fields={"WORK_ORDER_ID": "DRAFT-WO-2", "STRUCTURE_NUMBER_008": SN, "BDEPT": "B-16-061", "TOWN": "Boston",
                    "DATE_OPENED": TODAY.isoformat(), "WORK_TYPE": "Repair guardrail / bridge railing after collision",
                    "CATEGORY": "Repair", "CREW": rail_crew.crew, "EST_HOURS": rail_h, "STATUS": "Draft, awaiting approval"},
            body_markdown=(f"{header}\n\nTighten loose railing posts and repair the collision-damaged section "
                           f"(596 LF reported in 2022 and again in 2024). Estimated hours are the median of {rail_n} past railing work orders."),
            created_at=now,
        ),
    ]

    # ---------------- next steps ----------------
    next_steps = [
        NextStep(1, "Ask the District Bridge Inspection Engineer to review fascia beam 1 today.",
                 "The 2024 report says 'load path compromised' but rates the superstructure 5 (Fair) and marks it ASAP, not Immediate.",
                 [f[5].finding_id], ["DRAFT-CDL-1", "DRAFT-FHWA-1"], ev5),
        NextStep(2, "Book the district contractor for structural steel repair on the girders.",
                 "Flange section loss was reported in 2022 and again in 2024 with no steel repair work order in between, "
                 "and state crews cannot do steel repair.",
                 [f[2].finding_id, f[5].finding_id], ["DRAFT-WO-1"], [f[2].source, p[2].source]),
        NextStep(3, "Ask the capital program office whether a project will cover this bridge.",
                 "No project in the 2026-2030 STIP names B-16-061.", [], [],
                 [SourceRef(SourceLabel.REAL, STIP_URL, note="STIP Investments Report, Revision 10")]),
    ]

    # ---------------- view + summary ----------------
    counts = {}
    for c in comparisons:
        counts[c.status.value] = counts.get(c.status.value, 0) + 1
    max_urgency = max(x.urgency.rank for x in current.findings if x.urgency)
    view = BridgeView(
        bridge=bridge, current_report=current, prior_report=prior, rating_history=history, comparisons=comparisons,
        work_orders=wos, funding=funding, prices=prices, crew_matches=crew_matches, flags=flags,
        next_steps=next_steps, drafts=drafts, status_counts=counts, attention=Attention.POSSIBLE_CRITICAL,
        sort_key=[Attention.POSSIBLE_CRITICAL.order, -max_urgency, -(bridge.adt or 0)],
    )

    # extraction check: report ratings vs NBI history for the same year
    check = ExtractionCheck()
    by_year = {h.nbi_year: h for h in history}
    for rep in (prior, current):
        year = int(rep.inspection_date[:4])
        h = by_year.get(year)
        if not h:
            continue
        for name in ("deck", "superstructure", "substructure"):
            got, want = rating_int(getattr(rep.ratings, name)), rating_int(getattr(h.ratings, name))
            if got is None or want is None:
                continue
            check.total += 1
            if got == want:
                check.matched += 1
            else:
                check.mismatches.append(f"B-16-061 {year} {name}: report {got}, NBI {want}")

    summary = DashboardSummary(
        generated_at=now, is_fixture=True, reports_read=2, bridges_with_reports=1,
        recommended_not_done=counts.get("REPEATED_NOT_DONE", 0), worsened=counts.get("WORSENED", 0),
        possible_critical=sum(1 for fl in flags if fl.code == FlagCode.POSSIBLE_CRITICAL_FINDING),
        poor_bridges_total=39, poor_bridges_unfunded=32, needs_ocr=0, extraction_check=check,
        notes=["Fixture for one bridge (B-16-061). Findings transcribed by hand from the two simulated PDFs.",
               "poor_bridges_total and poor_bridges_unfunded come from a Dec 5 join of all 200 bridges with STIP Revision 10; recompute in the pipeline."],
    )
    dump_json(Dataset(summary=summary, bridges=[view]), args.out)
    print(f"wrote {args.out}: {len(current.findings)} current findings, {len(wos)} work orders, "
          f"{len(history)} history years, status counts {counts}, extraction check {check.matched}/{check.total}")


if __name__ == "__main__":
    main()
