"""Deterministic parser for the organizer's templated (simulated) inspection PDFs.

No LLM is involved: the simulated reports share one template, so plain text
extraction plus a small state machine is exact and auditable. Scanned copies
(no text layer) are detected and skipped; their digital twins are parsed.
"""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Tuple

from pypdf import PdfReader

from followthrough.config import org_path
from followthrough.models import (
    Finding, InspectionType, ParseMethod, Ratings, Report, Severity, SourceLabel, SourceRef, Urgency,
)
from followthrough.nbi import bdept_from_structure_number, bin_from_structure_number

SEVERITIES = {s.value for s in Severity}
URGENCIES = {u.value for u in Urgency}
QTY_RE = re.compile(r"^(-|[\d.,]+)\s*([A-Z]{1,4})?$")
DATE_RE = re.compile(r"^[A-Z]{3} \d{2}, \d{4}$")
BDEPT_RE = re.compile(r"^[A-Z]-\d{2}-\d{3}$")
SN_RE = re.compile(r"^[A-Z0-9]{15}$")
RATING_ITEMS = {"58": "deck", "59": "superstructure", "60": "substructure", "61": "channel", "62": "culvert"}
REC_PREFIX = re.compile(r"^\W*(Immediate|ASAP|Prioritize|Schedule|Continue)\b")
FILENAME_RE = re.compile(r"^(?P<bdept>[A-Z]-\d{2}-\d{3})_(?P<bin>[A-Z0-9]{3})_(?P<town>.+)_(?P<type>routine|special)_(?P<date>\d{4}-\d{2}-\d{2})")


def page_texts(path: Path) -> List[str]:
    return [(p.extract_text() or "") for p in PdfReader(str(path)).pages]


def is_scanned(texts: List[str]) -> bool:
    return sum(len(t.strip()) for t in texts) < 50


def _lines(text: str) -> List[str]:
    return [ln.strip() for ln in text.split("\n") if ln.strip()]


def _header(lines: List[str]) -> dict:
    out: dict = {}
    for i, ln in enumerate(lines):
        if ln == "FORMAT)" and i + 1 < len(lines):
            out["inspection_label"] = lines[i + 1]
        if "bdept" not in out and BDEPT_RE.match(ln):
            out["bdept"] = ln
            out["bin"] = lines[i + 1] if i + 1 < len(lines) else None
            out["town"] = lines[i + 2].title() if i + 2 < len(lines) else None
        if "structure_number" not in out and SN_RE.match(ln) and "bdept" in out:
            out["structure_number"] = ln
        if "date" not in out and DATE_RE.match(ln):
            out["date"] = datetime.strptime(ln.title(), "%b %d, %Y").date().isoformat()
    return out


def _ratings(lines: List[str]) -> Ratings:
    r = Ratings()
    try:
        start = lines.index("CONDITION RATINGS (NBI 0-9)")
    except ValueError:
        return r
    i = start
    while i < len(lines) - 2 and lines[i] != "DEFICIENCY SUMMARY":
        if lines[i] in RATING_ITEMS and re.match(r"^[0-9N]$", lines[i + 2]):
            setattr(r, RATING_ITEMS[lines[i]], lines[i + 2])
            i += 3
            continue
        i += 1
    return r


def _deficiencies(lines: List[str]) -> List[Tuple[int, str, str, str, Optional[float], Optional[str], str, str]]:
    """Return (item, component, element, description, qty, unit, severity, urgency) rows."""
    try:
        start = lines.index("URGENCY", lines.index("DEFICIENCY SUMMARY")) + 1
    except ValueError:
        return []
    rows = []
    i, expected = start, 1
    while i < len(lines):
        ln = lines[i]
        if ln.startswith("Severity: Minor"):
            break
        if ln == str(expected) and i + 1 < len(lines) and " / " in lines[i + 1]:
            component, element = [s.strip() for s in lines[i + 1].split(" / ", 1)]
            j, desc = i + 2, []
            while j < len(lines) and not QTY_RE.match(lines[j]):
                desc.append(lines[j])
                j += 1
            if j + 2 >= len(lines):
                break
            m = QTY_RE.match(lines[j])
            qty = None
            if m and m.group(1) != "-":
                qty = float(m.group(1).replace(",", ""))
            unit = m.group(2) if m else None
            sev, urg = lines[j + 1], lines[j + 2]
            if sev in SEVERITIES and urg in URGENCIES:
                rows.append((expected, component, element, " ".join(desc), qty, unit, sev, urg))
                expected += 1
                i = j + 3
                continue
        i += 1
    return rows


def _table_rows(table: List[str]) -> int:
    """Count rows printed in the deficiency table: a bare number followed by 'COMPONENT / Element'."""
    return sum(1 for i in range(len(table) - 1) if table[i].isdigit() and " / " in table[i + 1])


def _recommendations(texts: List[str]) -> List[str]:
    full = "\n".join(texts)
    if "RECOMMENDATIONS" not in full:
        return []
    block = full.split("RECOMMENDATIONS", 1)[1]
    block = block.split("SYNTHETIC - NOT A REAL INSPECTION", 1)[0]
    recs: List[str] = []
    for ln in _lines(block):
        clean = re.sub(r"^[^\w]+", "", ln)
        if REC_PREFIX.match(ln) or not recs:
            recs.append(clean)
        else:
            recs[-1] = f"{recs[-1]} {clean}"
    return recs


def _inspection_type(label: Optional[str], file_type: Optional[str]) -> InspectionType:
    text = (label or file_type or "").lower()
    if "special" in text:
        return InspectionType.SPECIAL
    if "routine" in text:
        return InspectionType.ROUTINE
    return InspectionType.OTHER


def parse_report(path: Path) -> Report:
    texts = page_texts(path)
    m = FILENAME_RE.match(path.stem)
    meta = m.groupdict() if m else {}
    source = SourceRef(SourceLabel.SIMULATED, org_path(path))
    if is_scanned(texts):
        return Report(
            report_id=path.stem, structure_number=None, bdept=meta.get("bdept", ""), bin=meta.get("bin"),
            town=(meta.get("town") or "").replace("_", " ") or None,
            inspection_type=_inspection_type(None, meta.get("type")), inspection_date=meta.get("date"),
            page_count=len(texts), is_scanned=True, parse_method=None, parse_complete=False, source=source,
        )
    lines = _lines(texts[0]) if texts else []
    head = _header(lines)
    report_id = path.stem
    findings = [
        Finding(
            finding_id=f"{report_id}#{item}", report_id=report_id, item_no=item, component=comp, element=elem,
            description=desc, qty=qty, qty_unit=unit, severity=Severity(sev), urgency=Urgency(urg),
            source=SourceRef(SourceLabel.SIMULATED, org_path(path), page=1, quote=desc),
        )
        for item, comp, elem, desc, qty, unit, sev, urg in _deficiencies(lines)
    ]
    recs = _recommendations(texts[1:] if len(texts) > 1 else texts)
    for f in findings:  # attach the matching recommendation line, if any
        key = (f.description or "")[:40].lower()
        f.recommendation_text = next((r for r in recs if key and key in r.lower()), None)
    # completeness: the highest "#" printed in the table should equal the number parsed
    table = lines[lines.index("DEFICIENCY SUMMARY"):] if "DEFICIENCY SUMMARY" in lines else []
    sn = head.get("structure_number")
    report = Report(
        report_id=report_id, structure_number=sn, bdept=head.get("bdept") or meta.get("bdept", ""),
        bin=head.get("bin") or meta.get("bin"), town=head.get("town"),
        inspection_type=_inspection_type(head.get("inspection_label"), meta.get("type")),
        inspection_date=head.get("date") or meta.get("date"), ratings=_ratings(lines), findings=findings,
        recommendations=recs, team_roles=["Team leader", "Inspector"], page_count=len(texts),
        is_scanned=False, parse_method=ParseMethod.TEXT_TEMPLATE, source=source,
        extra={"inspection_label": head.get("inspection_label")},
    )
    report.parse_complete = bool(table) and _table_rows(table) == len(findings)
    if sn and not report.bdept:
        report.bdept = bdept_from_structure_number(sn)
        report.bin = bin_from_structure_number(sn)
    return report
