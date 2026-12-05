# pyright: basic, reportOptionalMemberAccess=false, reportOptionalSubscript=false
"""Plain-language consistency flags."""

from __future__ import annotations

from typing import Dict, List, Optional

from followthrough.models import (
    Comparison, Finding, FindingStatus, Flag, FlagCode, RatingHistoryPoint, Report, Severity, SourceLabel, SourceRef,
    Urgency, rating_int, RATING_WORDS,
)
from followthrough.nbi import COMPONENT_TO_RATING_FIELD

HANDBOOK = SourceRef(SourceLabel.REAL, "data/bridges/rules/PUBLIC_massdot_inspection_handbook/bih_chapter4.pdf",
                     note="MassDOT Bridge Inspection Handbook ch. 4, s. 4.5.8 and urgency codes")
CRITICAL_WORDS = ("load path compromised", "imminent", "rusted through", "voids forming", "undermining up to")


def history_for_report(points: List[RatingHistoryPoint], inspection_date: Optional[str]) -> Optional[RatingHistoryPoint]:
    """The NBI row that recorded this inspection: match Item 90 (MMYY), else the same NBI year."""
    if not inspection_date:
        return None
    mmyy = inspection_date[5:7] + inspection_date[2:4]
    exact = [p for p in points if p.extra.get("date_of_inspect") == mmyy]
    if exact:
        return exact[0]
    return next((p for p in points if p.nbi_year == int(inspection_date[:4])), None)


def is_possible_critical(f: Finding) -> bool:
    text = (f.description or "").lower()
    if f.severity == Severity.CRITICAL or any(w in text for w in CRITICAL_WORDS):
        return True
    # Immediate urgency counts unless the severity says Minor/Moderate; that combination is flagged instead.
    return f.urgency == Urgency.IMMEDIATE and not is_urgency_mismatch(f)


def is_urgency_mismatch(f: Finding) -> bool:
    return f.urgency == Urgency.IMMEDIATE and f.severity in (Severity.MINOR, Severity.MODERATE)


def _short(f: Finding, n: int = 70) -> str:
    d = f.description or ""
    return d if len(d) <= n else d[: n - 1].rsplit(" ", 1)[0] + "..."


def _rating_word(value: Optional[str]) -> str:
    v = rating_int(value)
    return f"{v} ({RATING_WORDS.get(v, '')})" if v is not None else str(value)


def flags_for(reports: List[Report], findings: Dict[str, Finding], comparisons: List[Comparison],
              history: List[RatingHistoryPoint], unmapped: List[Finding]) -> List[Flag]:
    out: List[Flag] = []
    # dict.fromkeys keeps report order; a set made the flag and next-step order change between builds
    current_ids = list(dict.fromkeys(c.current_finding_id for c in comparisons if c.current_finding_id))
    rep_by_id = {r.report_id: r for r in reports}
    for fid in current_ids:
        f = findings[fid]
        rep = rep_by_id.get(f.report_id)
        ev = [f.source] if f.source else []
        if is_possible_critical(f):
            out.append(Flag(FlagCode.POSSIBLE_CRITICAL_FINDING,
                            f"{f.element}: \"{_short(f)}\" ({f.severity.value if f.severity else '?'}, "
                            f"{f.urgency.value if f.urgency else '?'}). An engineer should decide whether this is a critical deficiency.",
                            fid, ev))
        if f.severity == Severity.CRITICAL and f.urgency != Urgency.IMMEDIATE:
            out.append(Flag(FlagCode.CRITICAL_NOT_IMMEDIATE,
                            f"{f.element}: marked Critical but urgency is {f.urgency.value if f.urgency else 'missing'}. "
                            "The MassDOT handbook says critical deficiencies need Immediate action.", fid, ev + [HANDBOOK]))
        field = COMPONENT_TO_RATING_FIELD.get((f.component or "").upper())
        if rep and field and f.severity in (Severity.SEVERE, Severity.CRITICAL):
            r = rating_int(getattr(rep.ratings, field))
            if r is not None and r >= 5:
                out.append(Flag(FlagCode.RATING_FINDING_MISMATCH,
                                f"The report rates the {field} {_rating_word(getattr(rep.ratings, field))} "
                                f"but lists a {f.severity.value} finding in it. Check the rating.", fid, ev))
        if is_urgency_mismatch(f):
            out.append(Flag(FlagCode.URGENCY_SEVERITY_MISMATCH,
                            f"{f.element}: marked {f.severity.value} but urgency Immediate. Check which one is right.",
                            fid, ev))
        if "not consistent with" in (f.description or "").lower():
            out.append(Flag(FlagCode.INSPECTOR_NOTED_INCONSISTENCY,
                            f"The inspector wrote that the {f.element.lower() if f.element else 'finding'} is not consistent "
                            "with the routine report rating.", fid, ev))
    for c in comparisons:
        if c.status == FindingStatus.REPEATED_WORK_LOGGED and c.current_finding_id:
            f = findings[c.current_finding_id]
            out.append(Flag(FlagCode.WORK_DONE_PROBLEM_PERSISTS,
                            f"{f.element}: work was logged after the last inspection, but the problem is reported again.",
                            f.finding_id, [f.source] if f.source else []))
    # extraction check against the NBI history for the report's year
    for rep in reports:
        h = history_for_report(history, rep.inspection_date)
        if not h or rep.is_scanned:
            continue
        for name in ("deck", "superstructure", "substructure"):
            a, b = rating_int(getattr(rep.ratings, name)), rating_int(getattr(h.ratings, name))
            if a is not None and b is not None and a != b:
                out.append(Flag(FlagCode.EXTRACTED_RATING_DIFFERS_FROM_NBI,
                                f"The {rep.inspection_date} {rep.inspection_type.value if rep.inspection_type else ''} report rates the {name} {a}; the NBI record for that inspection says {b}.",
                                None, [rep.source] if rep.source else []))
    for f in unmapped:
        out.append(Flag(FlagCode.NO_RULE_FOR_FINDING, f"No repair rule yet for \"{_short(f, 50)}\", so no price or crew.",
                        f.finding_id, [f.source] if f.source else []))
    return out
