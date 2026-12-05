// Hindsight view helpers over the generated contract (lib/contract.ts).
import { useCallback, useEffect, useState } from "react"

import type {
  Attention,
  BridgeView,
  Dataset,
  Draft,
  Finding,
  FindingStatus,
  SourceRef,
} from "@/lib/contract"
import type { Flag } from "@/lib/bridges"
import { withBasePath } from "@/lib/utils"

export const ATTENTION: Record<Attention, { flag: Flag | "new"; label: string }> = {
  POSSIBLE_CRITICAL: { flag: "critical", label: "Urgent" },
  WORSENED: { flag: "watch", label: "Getting worse" },
  NOT_DONE: { flag: "watch", label: "Not fixed" },
  NEW: { flag: "new", label: "To schedule" },
  NONE: { flag: "cleared", label: "Minor only" },
}

export const STATUS: Record<FindingStatus, { label: string; tone: "critical" | "warning" | "success" | "outline" | "secondary" }> = {
  WORSENED: { label: "Getting worse", tone: "warning" },
  REPEATED_NOT_DONE: { label: "Not fixed", tone: "warning" },
  REPEATED_WORK_LOGGED: { label: "Repaired, but back", tone: "warning" },
  NEW: { label: "New", tone: "outline" },
  NO_PRIOR_REPORT: { label: "Nothing to compare", tone: "secondary" },
  RESOLVED: { label: "Resolved", tone: "success" },
}

export const STATUS_ORDER: FindingStatus[] = [
  "WORSENED",
  "REPEATED_NOT_DONE",
  "REPEATED_WORK_LOGGED",
  "NEW",
  "NO_PRIOR_REPORT",
  "RESOLVED",
]

export const DRAFT_KIND: Record<Draft["kind"], string> = {
  CRITICAL_DEFICIENCY_LOG: "Critical log",
  FHWA_STATUS_REPORT: "FHWA report",
  FOLLOW_UP_NOTICE: "Follow-up",
  WORK_ORDER: "Work order",
}

export const DRAFT_ACTION: Record<Draft["kind"], string> = {
  CRITICAL_DEFICIENCY_LOG: "Review critical log",
  FHWA_STATUS_REPORT: "Review FHWA report",
  FOLLOW_UP_NOTICE: "Review follow-up notice",
  WORK_ORDER: "Review work order",
}

/** Who wrote a draft, from the contract's `created_by` ("template" or "llm:<model>"). */
export function writtenBy(createdBy: string | null | undefined): { label: string; model: string | null } {
  if (createdBy?.startsWith("llm:")) {
    const model = createdBy.slice(4)
    return { label: `AI: ${model}`, model }
  }
  return { label: "Template, no AI model", model: null }
}

export function draftSources(d: Draft, idx: Record<string, Finding>): SourceRef[] {
  return (d.finding_ids ?? []).flatMap((id) => {
    const s = idx[id]?.source
    return s ? [s] : []
  })
}

export async function loadDataset(): Promise<Dataset> {
  const res = await fetch(withBasePath("/data/dataset.json"))
  if (!res.ok) throw new Error(`dataset.json: ${res.status}`)
  return res.json()
}

export function findingIndex(v: BridgeView): Record<string, Finding> {
  const out: Record<string, Finding> = {}
  for (const r of [v.current_report, v.prior_report, ...(v.other_reports ?? [])]) {
    for (const f of r?.findings ?? []) out[f.finding_id] = f
  }
  return out
}

/** Where a source can be opened: report PDFs are served from /reports, URLs open as-is. */
export function sourceHref(s: SourceRef | null | undefined): string | null {
  if (!s) return null
  if (s.file.startsWith("http")) return s.file
  if (s.file.endsWith(".pdf") && s.file.includes("SIMULATED_inspection_reports")) {
    const name = s.file.split("/").pop()
    return withBasePath(`/reports/${name}${s.page ? `#page=${s.page}` : ""}`)
  }
  return null
}

const FRIENDLY_FILES: Record<string, string> = {
  "DERIVED_unit_costs.csv": "MassDOT bid prices",
  "SIMULATED_work_orders.csv": "Work orders",
  "DERIVED_rating_history.csv": "Federal bridge records",
  "DERIVED_bridges.csv": "Federal bridge records",
  "SIMULATED_crews_calendar.csv": "Crew calendar",
}

export const LABEL_TEXT: Record<SourceRef["label"], string> = {
  REAL: "Public",
  DERIVED: "Public",
  SIMULATED: "Sample data",
  COMPUTED: "Calculated",
}

export function sourceText(s: SourceRef): string {
  if (s.file.startsWith("http")) return s.note?.includes("STIP") ? "State funding plan (STIP)" : (s.note ?? "Source")
  const name = s.file.split("/").pop() ?? s.file
  if (name.endsWith(".pdf")) {
    const date = name.match(/(\d{4})-(\d{2})-\d{2}/)
    const when = date ? ` (${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][Number(date[2]) - 1]} ${date[1]})` : ""
    return `Inspection report${when}${s.page ? `, page ${s.page}` : ""}`
  }
  return `${FRIENDLY_FILES[name] ?? name}${s.row_id ? `, ${s.row_id}` : ""}`
}

export function money(n: number | null | undefined): string {
  if (n == null) return "not in the data"
  return n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n).toLocaleString()}`
}

// ---------------- approvals log (browser only; nothing is sent) ----------------

export type LogEntry = {
  at: string
  draft_id: string
  bdept: string
  title: string
  action: "APPROVED_NOT_SENT" | "REJECTED" | "UNDONE"
  body: string
  written_by?: string
  reviewer?: string
  role?: string
  edited?: boolean
  reason?: string
  sample?: boolean
}

const KEY = "ft-approvals-v1" // key kept so earlier approvals survive the rename

export function readApprovalLog(): LogEntry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]")
  } catch {
    return []
  }
}

export function useApprovals() {
  const [log, setLog] = useState<LogEntry[]>([])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage after mount
    setLog(readApprovalLog())
  }, [])
  const save = useCallback((next: LogEntry[]) => {
    setLog(next)
    localStorage.setItem(KEY, JSON.stringify(next))
  }, [])
  return { log, save }
}

/** Latest standing decision per draft; an UNDONE entry clears it. */
export function latestDecisions(entries: LogEntry[]): Map<string, LogEntry> {
  const m = new Map<string, LogEntry>()
  for (const e of entries) {
    if (e.action === "UNDONE") m.delete(e.draft_id)
    else m.set(e.draft_id, e)
  }
  return m
}

export function decisionLabel(e: LogEntry): string {
  if (e.action === "UNDONE") return "Undone"
  if (e.action === "REJECTED") return "Rejected"
  return e.edited ? "Approved with edits, not sent" : "Approved, not sent"
}

export function logToCsv(log: LogEntry[]): string {
  const esc = (s: string) => `"${s.replaceAll('"', '""')}"`
  const head = "at,draft_id,bridge,title,action,edited,reviewer,role,reason,written_by,sample,body"
  const rows = log.map((e) =>
    [e.at, e.draft_id, e.bdept, e.title, e.action, e.edited ? "yes" : "no", e.reviewer ?? "", e.role ?? "", e.reason ?? "", e.written_by ?? "", e.sample ? "yes" : "no", e.body]
      .map(esc)
      .join(",")
  )
  return [head, ...rows].join("\n")
}

// ---------------- plain-language layer (BridgeView.extra.plain, built by followthrough/plain.py) ----------------

export type Tone = "critical" | "warning" | "outline" | "secondary" | "success"

export type TimelineEvent = { date: string | null; text: string; kind: "report" | "work" | "related" | "pending" }

export type PlainProblem = {
  status: FindingStatus
  first_reported: string | null
  waiting: string | null
  fixed_since_first: boolean
  repair_after_inspection: boolean
  last_work: { date: string; id: string; work_type: string } | null
  pending: { date: string; id: string; work_type: string; status: string }[]
  history: string
  timeline: TimelineEvent[]
  severity: string | null
  urgency: string | null
  finding_id: string
  problem: string
  why: string
  tag: string
  tone: Tone
  minor: boolean
  inspector_words: string | null
  element: string | null
  source: SourceRef | null
}

export type PlainStep = { when: string; text: string; why: string; draft_ids: string[] }

export type PlainPlanRow = {
  fix: string
  work_type: string
  who: string
  when: string
  cost: string
  cost_detail: string
  notes: string[]
  finding_ids: string[]
  tone: Tone
  draft_ids: string[]
}

export type PlainStat = { icon: "alert" | "history" | "clock" | "banknote"; value: string; label: string; tone: Tone | null }

export type Plain = {
  official_name: string
  known_as: string[]
  search_terms: string[]
  stats: PlainStat[]
  no_follow_through_since: string | null
  unfixed_count: number
  name: string
  facts: string[]
  inspected: string
  headline: string
  summary: string[]
  problems: PlainProblem[]
  steps: PlainStep[]
  plan: PlainPlanRow[]
  plan_total: { low: number; high: number; priced: number; of: number; text: string } | null
  funding: { status: "in_plan" | "maybe" | "not_in_plan"; label: string; text: string; project_id: string | null; detail: string | null }
  counts: { open: number; urgent: number; repeated: number; minor: number }
}

export type Photo = { src: string; kind: string; credit: string }

export function plainOf(v: BridgeView): Plain | null {
  return (v.extra?.plain as Plain | undefined) ?? null
}

export function photoOf(v: BridgeView): Photo | null {
  const photo = v.extra?.photo as Photo | undefined
  return photo ? { ...photo, src: withBasePath(photo.src) } : null
}

export function nameOf(v: BridgeView): string {
  return plainOf(v)?.name ?? v.bridge.facility_carried ?? v.bridge.bdept
}

export function monthYear(iso: string | null | undefined): string {
  if (!iso) return ""
  const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(iso.slice(5, 7)) - 1]
  return `${m} ${iso.slice(0, 4)}`
}

/** Bridge numbers like B-16-061 inside free text (chat answers) → structure numbers. */
export const BDEPT_RE = /\b([A-Z]-\d{2}-\d{3})\b/g

// ---------------- who is approving (browser only; a stand-in for real sign-in) ----------------

export function whenText(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })
}

// ---------------- Hindsight card (BridgeView.extra.hindsight, built by followthrough/hindsight.py) ----------------

export type HindsightCard = {
  timeline: TimelineEvent[]
  act_today: boolean
  headline: string | null
  urgent: { inspector_words: string | null; source: SourceRef | null } | null
}

export function hindsightOf(v: BridgeView): HindsightCard | null {
  return (v.extra?.hindsight as HindsightCard | undefined) ?? null
}
