// Follow-Through view helpers over the generated contract (lib/contract.ts).
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"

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

export const ATTENTION: Record<Attention, { flag: Flag | "new"; label: string }> = {
  POSSIBLE_CRITICAL: { flag: "critical", label: "Critical?" },
  WORSENED: { flag: "watch", label: "Worse" },
  NOT_DONE: { flag: "watch", label: "Not done" },
  NEW: { flag: "new", label: "New" },
  NONE: { flag: "cleared", label: "Clear" },
}

export const STATUS: Record<FindingStatus, { label: string; tone: "critical" | "warning" | "success" | "outline" | "secondary" }> = {
  WORSENED: { label: "Worse", tone: "critical" },
  REPEATED_NOT_DONE: { label: "Not done", tone: "warning" },
  REPEATED_WORK_LOGGED: { label: "Fixed? Still there", tone: "warning" },
  NEW: { label: "New", tone: "outline" },
  NO_PRIOR_REPORT: { label: "No prior report", tone: "secondary" },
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

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? ""

export async function loadDataset(): Promise<Dataset> {
  const res = await fetch(`${BASE}/data/dataset.json`)
  if (!res.ok) throw new Error(`dataset.json: ${res.status}`)
  return res.json()
}

export type BridgeSpans = Record<string, { lines: [number, number][][]; osm_name?: string | null; osm_ref?: string | null }>

export async function loadSpans(): Promise<BridgeSpans> {
  const res = await fetch(`${BASE}/data/bridge_spans.json`)
  if (!res.ok) return {}
  const body: { spans?: BridgeSpans } = await res.json()
  return body.spans ?? {}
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
    return `${BASE}/reports/${name}${s.page ? `#page=${s.page}` : ""}`
  }
  return null
}

export function sourceText(s: SourceRef): string {
  const file = s.file.startsWith("http") ? (s.note ?? "Source") : s.file.split("/").pop()
  const where = s.page ? ` p.${s.page}` : s.row_id ? ` · ${s.row_id}` : ""
  return `${file}${where}`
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
  action: "APPROVED_NOT_SENT" | "UNDONE"
  body: string
}

const KEY = "ft-approvals-v1"

export function useApprovals() {
  const [log, setLog] = useState<LogEntry[]>([])
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage after mount
      setLog(JSON.parse(localStorage.getItem(KEY) ?? "[]"))
    } catch {
      setLog([])
    }
  }, [])
  const save = useCallback((next: LogEntry[]) => {
    setLog(next)
    localStorage.setItem(KEY, JSON.stringify(next))
  }, [])
  const approved = new Set<string>()
  for (const e of log) {
    if (e.action === "APPROVED_NOT_SENT") approved.add(e.draft_id)
    else approved.delete(e.draft_id)
  }
  return { log, save, approved }
}

export function approveDraft(log: LogEntry[], save: (next: LogEntry[]) => void, d: Draft, body: string, bdept: string) {
  const entry: LogEntry = { at: new Date().toISOString(), draft_id: d.draft_id, bdept, title: d.title, action: "APPROVED_NOT_SENT", body }
  const next = [...log, entry]
  save(next)
  toast("Approved, not sent", {
    description: d.title,
    action: {
      label: "Undo",
      onClick: () => save([...next, { ...entry, at: new Date().toISOString(), action: "UNDONE" }]),
    },
  })
}

export function logToCsv(log: LogEntry[]): string {
  const esc = (s: string) => `"${s.replaceAll('"', '""')}"`
  const rows = log.map((e) => [e.at, e.draft_id, e.bdept, e.title, e.action, e.body].map(esc).join(","))
  return ["at,draft_id,bridge,title,action,body", ...rows].join("\n")
}
