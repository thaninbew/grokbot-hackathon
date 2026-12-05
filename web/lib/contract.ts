// AUTO-GENERATED from followthrough/models.py by `python -m followthrough.contract_export`.
// Do not edit by hand. Change models.py and re-run the export.
export const CONTRACT_VERSION = "0.3.0";

export type SourceLabel = "REAL" | "DERIVED" | "SIMULATED" | "COMPUTED";

export type Severity = "Minor" | "Moderate" | "Severe" | "Critical";

export type Urgency = "Schedule" | "Prioritize" | "ASAP" | "Immediate";

export type InspectionType = "routine" | "special" | "other";

export type Condition = "G" | "F" | "P";

export type ParseMethod = "text_template" | "ocr_llm" | "manual";

export type FindingStatus = "NEW" | "WORSENED" | "REPEATED_NOT_DONE" | "REPEATED_WORK_LOGGED" | "RESOLVED" | "NO_PRIOR_REPORT";

export type Attention = "POSSIBLE_CRITICAL" | "WORSENED" | "NOT_DONE" | "NEW" | "NONE";

export type FundingMatchType = "NAMED" | "POSSIBLY_RELATED" | "NONE";

export type FlagCode = "POSSIBLE_CRITICAL_FINDING" | "RATING_FINDING_MISMATCH" | "CRITICAL_NOT_IMMEDIATE" | "INSPECTOR_NOTED_INCONSISTENCY" | "WORK_DONE_PROBLEM_PERSISTS" | "EXTRACTED_RATING_DIFFERS_FROM_NBI" | "NEEDS_OCR" | "PARSE_INCOMPLETE" | "NO_RULE_FOR_FINDING" | "URGENCY_SEVERITY_MISMATCH";

export type DraftKind = "WORK_ORDER" | "CRITICAL_DEFICIENCY_LOG" | "FHWA_STATUS_REPORT" | "FOLLOW_UP_NOTICE";

export type DraftStatus = "DRAFT" | "APPROVED_NOT_SENT" | "REJECTED";

export type ReviewAction = "APPROVE" | "EDIT" | "REJECT";

export type LlmDecision = "PENDING" | "APPROVED" | "EDITED" | "REJECTED";

export interface SourceRef {
  label: SourceLabel;
  file: string;
  page?: number | null;
  row_id?: string | null;
  quote?: string | null;
  note?: string | null;
  extra?: Record<string, unknown>;
}

export interface Ratings {
  deck?: string | null;
  superstructure?: string | null;
  substructure?: string | null;
  channel?: string | null;
  culvert?: string | null;
}

export interface Bridge {
  structure_number: string;
  bdept: string;
  bin: string;
  town?: string | null;
  facility_carried?: string | null;
  feature_intersected?: string | null;
  district?: string | null;
  owner_code?: string | null;
  owner?: string | null;
  nhs?: boolean | null;
  adt?: number | null;
  adt_year?: number | null;
  pct_trucks?: number | null;
  detour_km?: number | null;
  year_built?: number | null;
  year_reconstructed?: number | null;
  structure_type?: string | null;
  condition?: Condition | null;
  ratings?: Ratings;
  lowest_rating?: number | null;
  deck_area?: number | null;
  scour_code?: string | null;
  status_item41?: string | null;
  inspect_freq_months?: number | null;
  fracture_critical_code?: string | null;
  lat?: number | null;
  lon?: number | null;
  cluster?: string | null;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface RatingHistoryPoint {
  nbi_year: number;
  ratings?: Ratings;
  condition?: Condition | null;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface Finding {
  finding_id: string;
  report_id: string;
  item_no: number;
  component?: string | null;
  element?: string | null;
  description?: string | null;
  qty?: number | null;
  qty_unit?: string | null;
  severity?: Severity | null;
  urgency?: Urgency | null;
  recommendation_text?: string | null;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface Report {
  report_id: string;
  structure_number: string | null;
  bdept: string;
  bin?: string | null;
  town?: string | null;
  inspection_type?: InspectionType | null;
  inspection_date?: string | null;
  ratings?: Ratings;
  findings?: Array<Finding>;
  recommendations?: Array<string>;
  team_roles?: Array<string>;
  page_count?: number | null;
  is_scanned?: boolean;
  parse_method?: ParseMethod | null;
  parse_complete?: boolean | null;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface WorkOrder {
  work_order_id: string;
  structure_number?: string | null;
  bdept?: string | null;
  town?: string | null;
  date_opened?: string | null;
  work_type?: string | null;
  category?: string | null;
  crew?: string | null;
  est_hours?: number | null;
  status?: string | null;
  date_closed?: string | null;
  actual_hours?: number | null;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface Crew {
  crew: string;
  district?: string | null;
  crew_size?: number | null;
  hours_per_week?: number | null;
  can_do?: Array<string>;
  cannot_do?: Array<string>;
  winter_restriction?: string | null;
  booked_through?: string | null;
  is_contractor?: boolean;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface PayItem {
  item_no: string;
  description: string;
  unit?: string | null;
  quantity?: number | null;
  office_estimate_unit?: number | null;
  low_bid_unit?: number | null;
  avg_other_bids_unit?: number | null;
  project_id?: string | null;
  project_description?: string | null;
  bid_open_date?: string | null;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface StipProject {
  project_id: string;
  year?: number | null;
  mpo?: string | null;
  municipality?: string | null;
  description?: string | null;
  district?: string | null;
  funding_source?: string | null;
  adjusted_tfpc?: number | null;
  total_programmed_funds?: number | null;
  federal_funds?: number | null;
  non_federal_funds?: number | null;
  bridge_numbers?: Array<string>;
  source?: SourceRef | null;
  extra?: Record<string, unknown>;
}

export interface Comparison {
  status: FindingStatus;
  current_finding_id?: string | null;
  prior_finding_id?: string | null;
  similarity?: number | null;
  change_notes?: Array<string>;
  matched_work_order_ids?: Array<string>;
  work_order_note?: string | null;
  extra?: Record<string, unknown>;
}

export interface FundingMatch {
  match_type: FundingMatchType;
  projects?: Array<StipProject>;
  plain_text?: string | null;
  extra?: Record<string, unknown>;
}

export interface PriceEstimate {
  finding_id?: string | null;
  work_type?: string | null;
  pay_item_nos?: Array<string>;
  pay_item_descriptions?: Array<string>;
  unit?: string | null;
  unit_price_low?: number | null;
  unit_price_high?: number | null;
  qty_used?: number | null;
  total_low?: number | null;
  total_high?: number | null;
  plain_text?: string | null;
  basis_note?: string | null;
  sources?: Array<SourceRef>;
  extra?: Record<string, unknown>;
}

export interface CrewMatch {
  finding_id?: string | null;
  work_type?: string | null;
  crew?: string | null;
  contractor_needed?: boolean;
  earliest_start?: string | null;
  blockers?: Array<string>;
  est_hours_median?: number | null;
  est_hours_n?: number;
  plain_text?: string | null;
  extra?: Record<string, unknown>;
}

export interface Flag {
  code: FlagCode;
  plain_text: string;
  finding_id?: string | null;
  evidence?: Array<SourceRef>;
  explanation?: string | null;
  audit_record_id?: string | null;
  extra?: Record<string, unknown>;
}

export interface NextStep {
  step_no: number;
  action: string;
  reason: string;
  finding_ids?: Array<string>;
  draft_ids?: Array<string>;
  evidence?: Array<SourceRef>;
  written_by?: string;
  audit_record_id?: string | null;
  extra?: Record<string, unknown>;
}

export interface Draft {
  draft_id: string;
  kind: DraftKind;
  structure_number: string;
  title: string;
  finding_ids?: Array<string>;
  fields?: Record<string, unknown>;
  body_markdown?: string;
  status?: DraftStatus;
  created_by?: string;
  created_at?: string | null;
  audit_record_id?: string | null;
  extra?: Record<string, unknown>;
}

export interface ApprovalLogEntry {
  timestamp: string;
  reviewer_name: string;
  draft_id: string;
  structure_number: string;
  action: ReviewAction;
  note?: string | null;
  draft_hash?: string | null;
  extra?: Record<string, unknown>;
}

export interface LlmUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  thinking_tokens?: number | null;
  cache_read_tokens?: number | null;
}

export interface LlmHumanDecision {
  decision?: LlmDecision;
  by?: string | null;
  at?: string | null;
  note?: string | null;
}

export interface LlmAuditRecord {
  record_id: string;
  created_at: string;
  provider: string;
  model: string;
  purpose: string;
  effort?: string | null;
  structure_numbers?: Array<string>;
  bdepts?: Array<string>;
  finding_ids?: Array<string>;
  draft_ids?: Array<string>;
  target?: string | null;
  system_prompt?: string | null;
  user_prompt?: string | null;
  prompt_sha256?: string | null;
  prompt_chars?: number | null;
  prompt_truncated?: boolean;
  sources?: Array<SourceRef>;
  output_text?: string | null;
  output_json?: Record<string, unknown> | null;
  usage?: LlmUsage;
  cost_usd?: number | null;
  latency_ms?: number | null;
  cache_hit?: boolean;
  error?: string | null;
  decision?: LlmHumanDecision;
  is_sample?: boolean;
  extra?: Record<string, unknown>;
}

export interface LlmAuditLog {
  generated_at: string;
  contract_version?: string;
  records?: Array<LlmAuditRecord>;
  notes?: Array<string>;
  extra?: Record<string, unknown>;
}

export interface BridgeView {
  bridge: Bridge;
  current_report?: Report | null;
  prior_report?: Report | null;
  other_reports?: Array<Report>;
  rating_history?: Array<RatingHistoryPoint>;
  comparisons?: Array<Comparison>;
  work_orders?: Array<WorkOrder>;
  funding?: FundingMatch | null;
  prices?: Array<PriceEstimate>;
  crew_matches?: Array<CrewMatch>;
  flags?: Array<Flag>;
  next_steps?: Array<NextStep>;
  drafts?: Array<Draft>;
  status_counts?: Record<string, number>;
  attention?: Attention;
  sort_key?: Array<unknown>;
  extra?: Record<string, unknown>;
}

export interface ExtractionCheck {
  matched?: number;
  total?: number;
  mismatches?: Array<string>;
}

export interface DashboardSummary {
  generated_at: string;
  contract_version?: string;
  is_fixture?: boolean;
  reports_read?: number;
  bridges_with_reports?: number;
  recommended_not_done?: number;
  worsened?: number;
  possible_critical?: number;
  poor_bridges_total?: number | null;
  poor_bridges_unfunded?: number | null;
  needs_ocr?: number;
  extraction_check?: ExtractionCheck;
  notes?: Array<string>;
  extra?: Record<string, unknown>;
}

export interface Dataset {
  summary: DashboardSummary;
  bridges?: Array<BridgeView>;
  extra?: Record<string, unknown>;
}
