"""Shared data contract for Follow-Through.

Every module that produces data (parser, comparison, funding, pricing, crews,
drafts) writes these objects, and every view (Streamlit pages, or any other
front end) reads them. Keep this file the single source of truth.

Rules for changing the contract (so two people can work at once):
  1. Additive changes only during the hackathon: add new fields with a default
     (usually None or an empty list). Never rename or delete a field without
     telling your partner.
  2. Need something experimental? Put it in the `extra` dict that every object
     has. Promote it to a real field once it sticks.
  3. Bump CONTRACT_VERSION (minor for new fields, major for breaking changes)
     and re-run `python -m followthrough.contract_export` so the JSON Schema
     and TypeScript types in contract/ stay in sync.

Conventions:
  * Dates are ISO strings: "2026-12-05". Timestamps are ISO 8601 with timezone.
  * Money is US dollars as float. Quantities keep the unit printed in the source.
  * A value we could not find is None. Never fill in a guess.
  * Every object that comes from a file carries a SourceRef, so the UI can show
    where it came from and whether it is REAL or SIMULATED.

Works on Python 3.9+ with the standard library only.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field, fields, is_dataclass
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Optional, Type, TypeVar, Union, get_args, get_origin, get_type_hints

CONTRACT_VERSION = "0.3.0"


# ---------------------------------------------------------------------------
# Controlled vocabularies
# ---------------------------------------------------------------------------


class SourceLabel(str, Enum):
    """Where a value comes from. Shown as a badge in the UI."""

    REAL = "REAL"  # published data, as published (NBI, bid prices, STIP, real town reports)
    DERIVED = "DERIVED"  # built by the organizers from public sources
    SIMULATED = "SIMULATED"  # synthetic stand-in (inspection findings, work orders, crews)
    COMPUTED = "COMPUTED"  # produced by our own code from the above


class Severity(str, Enum):
    MINOR = "Minor"
    MODERATE = "Moderate"
    SEVERE = "Severe"
    CRITICAL = "Critical"

    @property
    def rank(self) -> int:
        return ["Minor", "Moderate", "Severe", "Critical"].index(self.value)


class Urgency(str, Enum):
    """Urgency legend printed on the simulated reports."""

    SCHEDULE = "Schedule"  # routine maintenance
    PRIORITIZE = "Prioritize"  # next maintenance cycle
    ASAP = "ASAP"  # within weeks
    IMMEDIATE = "Immediate"  # act now, notify the District Bridge Engineer

    @property
    def rank(self) -> int:
        return ["Schedule", "Prioritize", "ASAP", "Immediate"].index(self.value)


class InspectionType(str, Enum):
    ROUTINE = "routine"
    SPECIAL = "special"
    OTHER = "other"


class Condition(str, Enum):
    """FHWA overall condition: lowest of NBI items 58 to 62."""

    GOOD = "G"
    FAIR = "F"
    POOR = "P"


class ParseMethod(str, Enum):
    TEXT_TEMPLATE = "text_template"  # deterministic parser for the templated PDFs
    OCR_LLM = "ocr_llm"  # scanned page read by a vision model
    MANUAL = "manual"  # typed in by a person (fixtures)


class FindingStatus(str, Enum):
    """Result of comparing the current report with the previous one."""

    NEW = "NEW"  # not in the previous report
    WORSENED = "WORSENED"  # in both, and severity, urgency, quantity or rating got worse
    REPEATED_NOT_DONE = "REPEATED_NOT_DONE"  # in both, and no matching work order in between
    REPEATED_WORK_LOGGED = "REPEATED_WORK_LOGGED"  # in both, a matching work order was closed, problem persists
    RESOLVED = "RESOLVED"  # in the previous report, gone now
    NO_PRIOR_REPORT = "NO_PRIOR_REPORT"  # nothing to compare with

    @property
    def plain_label(self) -> str:
        return {
            "NEW": "New",
            "WORSENED": "Worse",
            "REPEATED_NOT_DONE": "Not done",
            "REPEATED_WORK_LOGGED": "Work logged, still there",
            "RESOLVED": "Resolved",
            "NO_PRIOR_REPORT": "No earlier report",
        }[self.value]


class Attention(str, Enum):
    """Most serious thing on a bridge, used for the list chip and the placeholder sort.
    Order matters: earlier = more serious."""

    POSSIBLE_CRITICAL = "POSSIBLE_CRITICAL"
    WORSENED = "WORSENED"
    NOT_DONE = "NOT_DONE"
    NEW = "NEW"
    NONE = "NONE"

    @property
    def order(self) -> int:
        return [a.value for a in Attention].index(self.value)


class FundingMatchType(str, Enum):
    NAMED = "NAMED"  # a STIP project description names this bridge number
    POSSIBLY_RELATED = "POSSIBLY_RELATED"  # same town and route, not named: engineer must check
    NONE = "NONE"


class FlagCode(str, Enum):
    POSSIBLE_CRITICAL_FINDING = "POSSIBLE_CRITICAL_FINDING"
    RATING_FINDING_MISMATCH = "RATING_FINDING_MISMATCH"
    CRITICAL_NOT_IMMEDIATE = "CRITICAL_NOT_IMMEDIATE"
    INSPECTOR_NOTED_INCONSISTENCY = "INSPECTOR_NOTED_INCONSISTENCY"
    WORK_DONE_PROBLEM_PERSISTS = "WORK_DONE_PROBLEM_PERSISTS"
    EXTRACTED_RATING_DIFFERS_FROM_NBI = "EXTRACTED_RATING_DIFFERS_FROM_NBI"
    NEEDS_OCR = "NEEDS_OCR"
    PARSE_INCOMPLETE = "PARSE_INCOMPLETE"
    NO_RULE_FOR_FINDING = "NO_RULE_FOR_FINDING"
    URGENCY_SEVERITY_MISMATCH = "URGENCY_SEVERITY_MISMATCH"  # e.g. a Minor finding coded Immediate (0.2.0)


class DraftKind(str, Enum):
    WORK_ORDER = "WORK_ORDER"
    CRITICAL_DEFICIENCY_LOG = "CRITICAL_DEFICIENCY_LOG"  # MassDOT handbook ch. 4, s. 4.7 (Attachment 4-13)
    FHWA_STATUS_REPORT = "FHWA_STATUS_REPORT"  # 23 CFR 650.313(q)(2)(ii)
    FOLLOW_UP_NOTICE = "FOLLOW_UP_NOTICE"  # MassDOT handbook ch. 4, s. 4.7.3


class DraftStatus(str, Enum):
    DRAFT = "DRAFT"
    APPROVED_NOT_SENT = "APPROVED_NOT_SENT"
    REJECTED = "REJECTED"


class ReviewAction(str, Enum):
    APPROVE = "APPROVE"
    EDIT = "EDIT"
    REJECT = "REJECT"


class LlmDecision(str, Enum):
    """What a person decided about the text an LLM call produced."""

    PENDING = "PENDING"
    APPROVED = "APPROVED"
    EDITED = "EDITED"
    REJECTED = "REJECTED"


# ---------------------------------------------------------------------------
# Building blocks
# ---------------------------------------------------------------------------


@dataclass
class SourceRef:
    """Pointer to evidence. `file` is a path relative to the organizer repo root
    (for example "data/bridges/docs/SIMULATED_inspection_reports/....pdf"), a path
    relative to our repo, or a URL."""

    label: SourceLabel
    file: str
    page: Optional[int] = None  # 1-based page in a PDF
    row_id: Optional[str] = None  # row key in a CSV/xlsx (work order ID, project ID, ...)
    quote: Optional[str] = None  # short exact quote, if useful
    note: Optional[str] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Ratings:
    """NBI condition ratings as printed: "0".."9" or "N" (not applicable). Use
    rating_int() for comparisons."""

    deck: Optional[str] = None  # item 58
    superstructure: Optional[str] = None  # item 59
    substructure: Optional[str] = None  # item 60
    channel: Optional[str] = None  # item 61
    culvert: Optional[str] = None  # item 62

    def as_dict(self) -> Dict[str, Optional[str]]:
        return {f.name: getattr(self, f.name) for f in fields(self)}


def rating_int(value: Optional[str]) -> Optional[int]:
    """'5' -> 5; 'N', '', None -> None."""
    if value is None:
        return None
    value = str(value).strip()
    return int(value) if value.isdigit() else None


RATING_WORDS = {
    9: "Excellent", 8: "Very good", 7: "Good", 6: "Satisfactory", 5: "Fair",
    4: "Poor", 3: "Serious", 2: "Critical", 1: "Imminent failure", 0: "Failed",
}


# ---------------------------------------------------------------------------
# Inputs (what we read)
# ---------------------------------------------------------------------------


@dataclass
class Bridge:
    """One bridge from DERIVED_bridges.csv (NBI 2025)."""

    structure_number: str  # NBI item 8, e.g. "B160614RMDOTNBI"; join key
    bdept: str  # "B-16-061" (chars 1-6 of the structure number, formatted)
    bin: str  # "4RM" (chars 7-9)
    town: Optional[str] = None
    facility_carried: Optional[str] = None  # item 7, road on the bridge
    feature_intersected: Optional[str] = None  # item 6A, what it crosses
    district: Optional[str] = None  # item 2, "01" or "06"
    owner_code: Optional[str] = None  # item 22
    owner: Optional[str] = None  # decoded owner name
    nhs: Optional[bool] = None  # item 104 == 1
    adt: Optional[int] = None  # item 29, vehicles per day
    adt_year: Optional[int] = None  # item 30
    pct_trucks: Optional[float] = None  # item 109
    detour_km: Optional[float] = None  # item 19
    year_built: Optional[int] = None  # item 27
    year_reconstructed: Optional[int] = None  # item 106 (None if never)
    structure_type: Optional[str] = None
    condition: Optional[Condition] = None
    ratings: Ratings = field(default_factory=Ratings)
    lowest_rating: Optional[int] = None
    deck_area: Optional[float] = None  # as published in DERIVED_bridges.csv (DECK_AREA)
    scour_code: Optional[str] = None  # item 113
    status_item41: Optional[str] = None  # item 41: A open, P posted, K closed, D shored, ...
    inspect_freq_months: Optional[int] = None  # item 91
    fracture_critical_code: Optional[str] = None  # item 92A
    lat: Optional[float] = None  # decimal degrees (decoded from NBI DDMMSSss)
    lon: Optional[float] = None  # decimal degrees, negative for west
    cluster: Optional[str] = None  # "Greater Boston" or "Western MA"
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class RatingHistoryPoint:
    """One year from DERIVED_rating_history.csv."""

    nbi_year: int
    ratings: Ratings = field(default_factory=Ratings)
    condition: Optional[Condition] = None
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Finding:
    """One row of a report's DEFICIENCY SUMMARY table."""

    finding_id: str  # f"{report_id}#{item_no}"
    report_id: str
    item_no: int
    component: Optional[str] = None  # as printed: "DECK", "SUPER", "SUB", ...
    element: Optional[str] = None  # as printed: "Beams/girders", "Railing", ...
    description: Optional[str] = None
    qty: Optional[float] = None
    qty_unit: Optional[str] = None  # "LF", "EA", "SF", ...
    severity: Optional[Severity] = None
    urgency: Optional[Urgency] = None
    recommendation_text: Optional[str] = None  # matching line from RECOMMENDATIONS, if any
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Report:
    """One inspection report (PDF)."""

    report_id: str  # file stem, e.g. "B-16-061_4RM_Boston_routine_2024-03-20"
    structure_number: Optional[str]
    bdept: str
    bin: Optional[str] = None
    town: Optional[str] = None
    inspection_type: Optional[InspectionType] = None
    inspection_date: Optional[str] = None  # ISO date
    ratings: Ratings = field(default_factory=Ratings)
    findings: List[Finding] = field(default_factory=list)
    recommendations: List[str] = field(default_factory=list)
    team_roles: List[str] = field(default_factory=list)  # roles only, never names
    page_count: Optional[int] = None
    is_scanned: bool = False
    parse_method: Optional[ParseMethod] = None
    parse_complete: Optional[bool] = None  # parsed findings == highest "#" in the table
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class WorkOrder:
    """One row of SIMULATED_work_orders.csv. Also the shape of a work order draft."""

    work_order_id: str
    structure_number: Optional[str] = None
    bdept: Optional[str] = None
    town: Optional[str] = None
    date_opened: Optional[str] = None
    work_type: Optional[str] = None  # controlled list in the CSV
    category: Optional[str] = None  # Routine, Repair, Preventive, Emergency
    crew: Optional[str] = None
    est_hours: Optional[float] = None
    status: Optional[str] = None  # Closed, Scheduled, "Deferred - winter", Open
    date_closed: Optional[str] = None
    actual_hours: Optional[float] = None
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Crew:
    """One row of SIMULATED_crews_calendar.csv."""

    crew: str
    district: Optional[str] = None
    crew_size: Optional[int] = None
    hours_per_week: Optional[float] = None
    can_do: List[str] = field(default_factory=list)
    cannot_do: List[str] = field(default_factory=list)
    winter_restriction: Optional[str] = None
    booked_through: Optional[str] = None  # ISO date
    is_contractor: bool = False
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class PayItem:
    """One row of DERIVED_unit_costs.csv (real MassDOT bid tabulations)."""

    item_no: str
    description: str
    unit: Optional[str] = None
    quantity: Optional[float] = None
    office_estimate_unit: Optional[float] = None
    low_bid_unit: Optional[float] = None
    avg_other_bids_unit: Optional[float] = None
    project_id: Optional[str] = None
    project_description: Optional[str] = None
    bid_open_date: Optional[str] = None
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class StipProject:
    """One project row of the MassDOT FFY 2026-2030 STIP Investments Report."""

    project_id: str
    year: Optional[int] = None
    mpo: Optional[str] = None
    municipality: Optional[str] = None
    description: Optional[str] = None
    district: Optional[str] = None
    funding_source: Optional[str] = None  # e.g. "NHPP", "BROFF", "NHPP-PEN"
    adjusted_tfpc: Optional[float] = None
    total_programmed_funds: Optional[float] = None
    federal_funds: Optional[float] = None
    non_federal_funds: Optional[float] = None
    bridge_numbers: List[str] = field(default_factory=list)  # regex [A-Z]-dd-ddd in description
    source: Optional[SourceRef] = None
    extra: Dict[str, Any] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Computed results (what we produce)
# ---------------------------------------------------------------------------


@dataclass
class Comparison:
    """One row of "what changed since the last inspection"."""

    status: FindingStatus
    current_finding_id: Optional[str] = None  # None when RESOLVED
    prior_finding_id: Optional[str] = None  # None when NEW / NO_PRIOR_REPORT
    similarity: Optional[float] = None  # description match score, 0-100
    change_notes: List[str] = field(default_factory=list)  # plain words: "quantity 5 EA to 7 EA"
    matched_work_order_ids: List[str] = field(default_factory=list)
    work_order_note: Optional[str] = None  # plain words about the work-order check
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class FundingMatch:
    match_type: FundingMatchType
    projects: List[StipProject] = field(default_factory=list)
    plain_text: Optional[str] = None  # "No project in the 2026-2030 STIP names this bridge."
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class PriceEstimate:
    """Planning-level price range from real MassDOT bid prices. Not an estimate."""

    finding_id: Optional[str] = None
    work_type: Optional[str] = None
    pay_item_nos: List[str] = field(default_factory=list)
    pay_item_descriptions: List[str] = field(default_factory=list)
    unit: Optional[str] = None
    unit_price_low: Optional[float] = None
    unit_price_high: Optional[float] = None
    qty_used: Optional[float] = None  # None when the finding's unit does not convert
    total_low: Optional[float] = None
    total_high: Optional[float] = None
    plain_text: Optional[str] = None
    basis_note: Optional[str] = None
    sources: List[SourceRef] = field(default_factory=list)
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class CrewMatch:
    finding_id: Optional[str] = None
    work_type: Optional[str] = None
    crew: Optional[str] = None  # None if nobody qualifies
    contractor_needed: bool = False
    earliest_start: Optional[str] = None  # ISO date
    blockers: List[str] = field(default_factory=list)  # plain words
    est_hours_median: Optional[float] = None
    est_hours_n: int = 0
    plain_text: Optional[str] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Flag:
    code: FlagCode
    plain_text: str  # what a judge or engineer reads
    finding_id: Optional[str] = None
    evidence: List[SourceRef] = field(default_factory=list)
    explanation: Optional[str] = None  # plain-language "why this matters", written by an LLM
    audit_record_id: Optional[str] = None  # LlmAuditRecord that wrote `explanation`
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class NextStep:
    """A plain-language action. At most three per bridge in the UI."""

    step_no: int
    action: str  # starts with a verb
    reason: str  # one line, plain words
    finding_ids: List[str] = field(default_factory=list)
    draft_ids: List[str] = field(default_factory=list)
    evidence: List[SourceRef] = field(default_factory=list)
    written_by: str = "template"  # "template" or "llm:<model>"
    audit_record_id: Optional[str] = None  # LlmAuditRecord that wrote action/reason, if an LLM did
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Draft:
    """Paperwork waiting for an engineer. Never sent by the tool."""

    draft_id: str
    kind: DraftKind
    structure_number: str
    title: str
    finding_ids: List[str] = field(default_factory=list)
    fields: Dict[str, Any] = field(default_factory=dict)  # structured form fields
    body_markdown: str = ""
    status: DraftStatus = DraftStatus.DRAFT
    created_by: str = "template"  # "template" or "llm:<model>"
    created_at: Optional[str] = None
    audit_record_id: Optional[str] = None  # LlmAuditRecord that wrote body/fields, if an LLM did
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ApprovalLogEntry:
    """One row of data/app/approvals.csv."""

    timestamp: str
    reviewer_name: str
    draft_id: str
    structure_number: str
    action: ReviewAction
    note: Optional[str] = None
    draft_hash: Optional[str] = None  # sha256 of the body that was approved
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class LlmUsage:
    """Token counts as the provider reported them. None when it did not report one."""

    input_tokens: Optional[int] = None
    output_tokens: Optional[int] = None
    thinking_tokens: Optional[int] = None
    cache_read_tokens: Optional[int] = None


@dataclass
class LlmHumanDecision:
    """The person's decision on what the call produced. Mirrors the approvals log."""

    decision: LlmDecision = LlmDecision.PENDING
    by: Optional[str] = None  # role or reviewer name as entered, never inferred
    at: Optional[str] = None  # ISO 8601 timestamp
    note: Optional[str] = None


@dataclass
class LlmAuditRecord:
    """One LLM call, provider-neutral (Claude API, grok CLI, ...). Written by followthrough/audit.py."""

    record_id: str  # "llm-<12 hex>"; AI-written fields carry it as audit_record_id
    created_at: str  # ISO 8601 with timezone
    provider: str  # "anthropic", "xai-grok-cli", ... ; "sample" for a fixture that called no model
    model: str
    purpose: str  # "explain flag", "draft next step", "urgency review", ...
    effort: Optional[str] = None  # "low", "medium", "high", ... as sent
    structure_numbers: List[str] = field(default_factory=list)
    bdepts: List[str] = field(default_factory=list)
    finding_ids: List[str] = field(default_factory=list)
    draft_ids: List[str] = field(default_factory=list)
    target: Optional[str] = None  # what it wrote: "draft:<draft_id>", "next_step:<structure_number>:<step_no>", "flag:<structure_number>:<index>"
    system_prompt: Optional[str] = None
    user_prompt: Optional[str] = None  # full text, or an excerpt when prompt_truncated
    prompt_sha256: Optional[str] = None  # of system + "\n\n" + full user prompt
    prompt_chars: Optional[int] = None
    prompt_truncated: bool = False
    sources: List[SourceRef] = field(default_factory=list)  # the evidence it was shown
    output_text: Optional[str] = None
    output_json: Optional[Dict[str, Any]] = None  # raw structured output, as returned
    usage: LlmUsage = field(default_factory=LlmUsage)
    cost_usd: Optional[float] = None
    latency_ms: Optional[int] = None
    cache_hit: bool = False
    error: Optional[str] = None
    decision: LlmHumanDecision = field(default_factory=LlmHumanDecision)
    is_sample: bool = False  # True for fixture records: no model was called
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class LlmAuditLog:
    """Top-level file: data/processed/audit.json, served as web/public/data/audit.json."""

    generated_at: str
    contract_version: str = CONTRACT_VERSION
    records: List[LlmAuditRecord] = field(default_factory=list)  # newest first
    notes: List[str] = field(default_factory=list)
    extra: Dict[str, Any] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# What the dashboard reads
# ---------------------------------------------------------------------------


@dataclass
class BridgeView:
    """Everything the Bridge detail page needs for one bridge."""

    bridge: Bridge
    current_report: Optional[Report] = None
    prior_report: Optional[Report] = None
    other_reports: List[Report] = field(default_factory=list)  # e.g. same-cycle special reports
    rating_history: List[RatingHistoryPoint] = field(default_factory=list)
    comparisons: List[Comparison] = field(default_factory=list)
    work_orders: List[WorkOrder] = field(default_factory=list)  # relevant ones, newest first
    funding: Optional[FundingMatch] = None
    prices: List[PriceEstimate] = field(default_factory=list)
    crew_matches: List[CrewMatch] = field(default_factory=list)
    flags: List[Flag] = field(default_factory=list)
    next_steps: List[NextStep] = field(default_factory=list)
    drafts: List[Draft] = field(default_factory=list)
    status_counts: Dict[str, int] = field(default_factory=dict)  # FindingStatus value -> count
    attention: Attention = Attention.NONE
    sort_key: List[Any] = field(default_factory=list)  # placeholder sort, see PROMPT.md 9.6
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ExtractionCheck:
    matched: int = 0
    total: int = 0
    mismatches: List[str] = field(default_factory=list)  # "B-16-061 2024 item 59: report 5, NBI 4"


@dataclass
class DashboardSummary:
    """The KPI strip on the Home page."""

    generated_at: str
    contract_version: str = CONTRACT_VERSION
    is_fixture: bool = False
    reports_read: int = 0
    bridges_with_reports: int = 0
    recommended_not_done: int = 0
    worsened: int = 0
    possible_critical: int = 0
    poor_bridges_total: Optional[int] = None
    poor_bridges_unfunded: Optional[int] = None
    needs_ocr: int = 0
    extraction_check: ExtractionCheck = field(default_factory=ExtractionCheck)
    notes: List[str] = field(default_factory=list)
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Dataset:
    """Top-level file: data/processed/dataset.json (and the fixtures)."""

    summary: DashboardSummary
    bridges: List[BridgeView] = field(default_factory=list)
    extra: Dict[str, Any] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Serialization helpers
# ---------------------------------------------------------------------------

T = TypeVar("T")


def to_dict(obj: Any) -> Any:
    """Dataclass/enum tree -> plain JSON-ready Python objects."""
    if is_dataclass(obj) and not isinstance(obj, type):
        return {f.name: to_dict(getattr(obj, f.name)) for f in fields(obj)}
    if isinstance(obj, Enum):
        return obj.value
    if isinstance(obj, (list, tuple)):
        return [to_dict(v) for v in obj]
    if isinstance(obj, dict):
        return {str(k): to_dict(v) for k, v in obj.items()}
    return obj


def _convert(tp: Any, value: Any) -> Any:
    if value is None:
        return None
    origin, args = get_origin(tp), get_args(tp)
    if origin is Union:
        options = [a for a in args if a is not type(None)]
        return _convert(options[0], value) if len(options) == 1 else value
    if origin in (list, List):
        return [_convert(args[0], v) for v in value] if args else list(value)
    if origin in (dict, Dict):
        return {k: _convert(args[1], v) for k, v in value.items()} if args else dict(value)
    if isinstance(tp, type) and issubclass(tp, Enum):
        return tp(value)
    if isinstance(tp, type) and is_dataclass(tp):
        return from_dict(tp, value)
    if tp is float and isinstance(value, int) and not isinstance(value, bool):
        return float(value)
    return value


def from_dict(cls: Type[T], data: Dict[str, Any]) -> T:
    """Plain dict -> dataclass. Unknown keys go into `extra` so newer files still load."""
    hints = get_type_hints(cls)
    known = {f.name for f in fields(cls)}  # type: ignore[arg-type]
    kwargs = {name: _convert(hints[name], data[name]) for name in known if name in data}
    unknown = {k: v for k, v in data.items() if k not in known}
    if unknown and "extra" in known:
        kwargs.setdefault("extra", {}).update(unknown)
    return cls(**kwargs)  # type: ignore[arg-type]


def dump_json(obj: Any, path: Union[str, Path]) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(to_dict(obj), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def load_dataset(path: Union[str, Path]) -> Dataset:
    return from_dict(Dataset, json.loads(Path(path).read_text(encoding="utf-8")))
