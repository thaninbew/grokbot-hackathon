# pyright: basic, reportArgumentType=false
"""Load the organizer CSVs and the STIP workbook into contract objects."""

from __future__ import annotations

import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Optional

from followthrough.config import BRIDGES_DIR, ORG_PREFIX, RULES_FILE, STIP_FILE, STIP_URL
from followthrough.models import (
    Bridge, Condition, Crew, PayItem, RatingHistoryPoint, Ratings, SourceLabel, SourceRef, StipProject, WorkOrder,
)
from followthrough.nbi import OWNER_NAMES, bdept_from_structure_number, bin_from_structure_number, nbi_coord

BRIDGE_NO_RE = re.compile(r"\b[A-Z]-\d{2}-\d{3}\b")


def _rows(name: str) -> List[dict]:
    with (BRIDGES_DIR / name).open(newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def num(value, cast=float):
    text = str(value if value is not None else "").strip()
    if text in ("", "N"):
        return None
    try:
        return cast(float(text)) if cast is int else cast(text)
    except ValueError:
        return None


def _ratings(r: dict) -> Ratings:
    def g(k):
        return (r.get(k) or "").strip() or None
    return Ratings(g("DECK_COND_058"), g("SUPERSTRUCTURE_COND_059"), g("SUBSTRUCTURE_COND_060"),
                   g("CHANNEL_COND_061"), g("CULVERT_COND_062"))


def load_rules() -> dict:
    return json.loads(RULES_FILE.read_text(encoding="utf-8"))


def load_bridges() -> Dict[str, Bridge]:
    out: Dict[str, Bridge] = {}
    for r in _rows("DERIVED_bridges.csv"):
        sn = r["STRUCTURE_NUMBER_008"].strip()
        cond = (r.get("BRIDGE_CONDITION") or "").strip()
        out[sn] = Bridge(
            structure_number=sn, bdept=bdept_from_structure_number(sn), bin=bin_from_structure_number(sn),
            town=r["TOWN"], facility_carried=" ".join(r["FACILITY_CARRIED_007"].split()),
            feature_intersected=" ".join(r["FEATURES_DESC_006A"].split()), district=r["HIGHWAY_DISTRICT_002"],
            owner_code=r["OWNER_022"], owner=OWNER_NAMES.get(r["OWNER_022"]), nhs=r["HIGHWAY_SYSTEM_104"] == "1",
            adt=num(r["ADT_029"], int), adt_year=num(r["YEAR_ADT_030"], int), pct_trucks=num(r["PERCENT_ADT_TRUCK_109"]),
            detour_km=num(r["DETOUR_KILOS_019"]), year_built=num(r["YEAR_BUILT_027"], int),
            year_reconstructed=(num(r["YEAR_RECONSTRUCTED_106"], int) or None),
            condition=Condition(cond) if cond in ("G", "F", "P") else None, ratings=_ratings(r),
            lowest_rating=num(r["LOWEST_RATING"], int), deck_area=num(r["DECK_AREA"]),
            scour_code=r["SCOUR_CRITICAL_113"], status_item41=r["OPEN_CLOSED_POSTED_041"],
            inspect_freq_months=num(r["INSPECT_FREQ_MONTHS_091"], int), fracture_critical_code=r["FRACTURE_092A"],
            lat=nbi_coord(r["LAT_016"], longitude=False), lon=nbi_coord(r["LONG_017"], longitude=True),
            cluster=r["CLUSTER"], source=SourceRef(SourceLabel.DERIVED, f"{ORG_PREFIX}/DERIVED_bridges.csv", row_id=sn),
        )
    return out


def load_history() -> Dict[str, List[RatingHistoryPoint]]:
    out: Dict[str, List[RatingHistoryPoint]] = defaultdict(list)
    for r in _rows("DERIVED_rating_history.csv"):
        sn = r["CURRENT_STRUCTURE_NUMBER_008"].strip()
        cond = (r.get("BRIDGE_CONDITION") or "").strip()
        out[sn].append(RatingHistoryPoint(
            nbi_year=int(r["NBI_YEAR"]), ratings=_ratings(r), condition=Condition(cond) if cond in ("G", "F", "P") else None,
            source=SourceRef(SourceLabel.DERIVED, f"{ORG_PREFIX}/DERIVED_rating_history.csv", row_id=f"{sn}:{r['NBI_YEAR']}"),
            extra={"date_of_inspect": (r.get("DATE_OF_INSPECT_090") or "").strip().zfill(4)},
        ))
    for pts in out.values():
        pts.sort(key=lambda p: p.nbi_year)
    return out


def load_work_orders() -> List[WorkOrder]:
    return [WorkOrder(
        work_order_id=r["WORK_ORDER_ID"], structure_number=r["STRUCTURE_NUMBER_008"], bdept=r["BDEPT"], town=r["TOWN"],
        date_opened=r["DATE_OPENED"] or None, work_type=r["WORK_TYPE"], category=r["CATEGORY"], crew=r["CREW"],
        est_hours=num(r["EST_HOURS"]), status=r["STATUS"], date_closed=r["DATE_CLOSED"] or None,
        actual_hours=num(r["ACTUAL_HOURS"]),
        source=SourceRef(SourceLabel.SIMULATED, f"{ORG_PREFIX}/SIMULATED_work_orders.csv", row_id=r["WORK_ORDER_ID"]),
    ) for r in _rows("SIMULATED_work_orders.csv")]


def load_crews() -> List[Crew]:
    crews = []
    for r in _rows("SIMULATED_crews_calendar.csv"):
        crews.append(Crew(
            crew=r["CREW"], district=r["DISTRICT"], crew_size=num(r["CREW_SIZE"], int),
            hours_per_week=num(r["HOURS_PER_WEEK_AVAILABLE"]),
            can_do=[s.strip() for s in r["CAN_DO"].split(",") if s.strip()],
            cannot_do=[s.strip() for s in r["CANNOT_DO"].split(",") if s.strip()],
            winter_restriction=r["WINTER_RESTRICTION"] or None, booked_through=r["BOOKED_THROUGH"] or None,
            is_contractor="CONTRACTOR" in r["CREW"],
            source=SourceRef(SourceLabel.SIMULATED, f"{ORG_PREFIX}/SIMULATED_crews_calendar.csv", row_id=r["CREW"]),
        ))
    return crews


def load_pay_items() -> List[PayItem]:
    return [PayItem(
        item_no=r["item_no"].strip(), description=r["item_description"].strip(), unit=r["unit"].strip() or None,
        quantity=num(r["quantity"]), office_estimate_unit=num(r["office_estimate_unit"]), low_bid_unit=num(r["low_bid_unit"]),
        avg_other_bids_unit=num(r["avg_other_bids_unit"]), project_id=r["project_id"],
        project_description=r["project_description"], bid_open_date=r["bid_open_date"],
        source=SourceRef(SourceLabel.DERIVED, f"{ORG_PREFIX}/DERIVED_unit_costs.csv", row_id=r["item_no"].strip(),
                         note=r["source_pdf"]),
    ) for r in _rows("DERIVED_unit_costs.csv")]


def load_stip(path: Path = STIP_FILE) -> List[StipProject]:
    """Project rows from every year sheet. Section and subtotal rows (no 4-digit year) are skipped."""
    from openpyxl import load_workbook

    wb = load_workbook(str(path), read_only=True, data_only=True)
    projects: List[StipProject] = []
    for ws in wb.worksheets:
        header: Optional[List[str]] = None
        for row in ws.iter_rows(values_only=True):
            cells = list(row)
            if header is None:
                if cells and str(cells[0]).strip() == "Year":
                    header = [str(c).strip() if c is not None else "" for c in cells]
                continue
            rec = dict(zip(header, cells))
            year = rec.get("Year")
            try:
                year_int = int(float(year))
            except (TypeError, ValueError):
                continue
            if not (2000 <= year_int <= 2100) or rec.get("MassDOT Project ID") in (None, ""):
                continue
            desc = str(rec.get("MassDOT Project Description") or "")
            pid = str(rec.get("MassDOT Project ID")).split(".")[0]
            projects.append(StipProject(
                project_id=pid, year=year_int, mpo=rec.get("MPO"), municipality=rec.get("Municipality"),
                description=desc, district=str(rec.get("District") or "") or None, funding_source=rec.get("Funding Source"),
                adjusted_tfpc=num(rec.get("Adjusted TFPC")), total_programmed_funds=num(rec.get("Total Programmed Funds")),
                federal_funds=num(rec.get("Federal Funds")), non_federal_funds=num(rec.get("Non-Federal Funds")),
                bridge_numbers=sorted(set(BRIDGE_NO_RE.findall(desc))),
                source=SourceRef(SourceLabel.REAL, STIP_URL, row_id=f"{ws.title}:{pid}", note="STIP Investments Report, Revision 10"),
            ))
    return projects
