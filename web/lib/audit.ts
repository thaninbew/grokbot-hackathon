// LLM audit trail helpers over the generated contract (lib/contract.ts).
import type { LlmAuditLog, LlmAuditRecord, LlmDecision } from "@/lib/contract"
import { withBasePath } from "@/lib/utils"
import type { LogEntry } from "@/lib/ft"
import { reviewerLabel } from "@/lib/reviewers"

export async function loadAudit(): Promise<LlmAuditLog> {
  const res = await fetch(withBasePath("/data/audit.json"))
  if (!res.ok) throw new Error(`audit.json: ${res.status}`)
  return res.json()
}

export function modelName(model: string): string {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(model)
  return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : model
}

const VERB: Record<string, string> = {
  "explain flag": "explained a flag",
  "draft next step": "drafted a next step",
  "urgency review": "reviewed urgency",
}

export function purposeVerb(purpose: string): string {
  return VERB[purpose] ?? `ran "${purpose}"`
}

export type EffectiveDecision = { decision: LlmDecision; by: string | null; at: string | null; local: boolean }

/** File decision, overlaid with this browser's approvals log for drafts the call wrote. */
export function decisionFor(r: LlmAuditRecord, decisions: Map<string, LogEntry>): EffectiveDecision {
  const file = r.decision
  const decided = file?.decision ?? "PENDING"
  if (decided !== "PENDING") return { decision: decided, by: file?.by ?? null, at: file?.at ?? null, local: false }
  const hit = (r.draft_ids ?? []).map((id) => decisions.get(id)).find((e) => e != null)
  if (hit) {
    const decision: LlmDecision = hit.action === "REJECTED" ? "REJECTED" : hit.edited ? "EDITED" : "APPROVED"
    return { decision, by: reviewerLabel(hit), at: hit.at, local: true }
  }
  return { decision: "PENDING", by: null, at: null, local: false }
}

export const DECISION_LABEL: Record<LlmDecision, string> = {
  PENDING: "Not reviewed",
  APPROVED: "Approved",
  EDITED: "Edited",
  REJECTED: "Rejected",
}

const ET = { timeZone: "America/New_York" } as const

export function when(iso: string | null | undefined): string {
  if (!iso) return "not in the data"
  const d = new Date(iso)
  const day = d.toLocaleDateString("en-US", { ...ET, month: "short", day: "numeric" })
  const time = d.toLocaleTimeString("en-US", { ...ET, hour: "numeric", minute: "2-digit" })
  return `${day} at ${time} ET`
}

export function seconds(ms: number | null | undefined): string {
  return ms == null ? "not in the data" : `${(ms / 1000).toFixed(1)} s`
}

export function usd(n: number | null | undefined): string {
  if (n == null) return "not in the data"
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`
}

export function tokens(r: LlmAuditRecord): number {
  return (r.usage?.input_tokens ?? 0) + (r.usage?.output_tokens ?? 0)
}

export function summaryLine(r: LlmAuditRecord, d: EffectiveDecision): string {
  const bridges = (r.bdepts ?? []).join(", ")
  const head = `${modelName(r.model)} ${purposeVerb(r.purpose)}${bridges ? ` for ${bridges}` : ""} on ${when(r.created_at)}`
  const outcome = r.error ? `not used (${r.error})` : d.decision === "PENDING" ? "not reviewed yet" : `${DECISION_LABEL[d.decision].toLowerCase()} by ${d.by ?? "someone not recorded"}`
  return `${head}; ${seconds(r.latency_ms)}; ${usd(r.cost_usd)}; ${outcome}`
}

/** The answer as readable text: the explanation, or the first string field. */
export function answerText(r: LlmAuditRecord): string | null {
  const out = r.output_json
  if (r.output_text) return r.output_text
  if (!out) return null
  const first = Object.values(out).find((v) => typeof v === "string")
  return typeof out.explanation === "string" ? out.explanation : typeof first === "string" ? first : null
}

export function auditToCsv(records: LlmAuditRecord[], decisions: Map<string, LogEntry>): string {
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`
  const head = [
    "record_id", "created_at", "provider", "model", "effort", "purpose", "bridges", "finding_ids", "draft_ids", "target",
    "input_tokens", "output_tokens", "thinking_tokens", "cache_read_tokens", "cost_usd", "latency_ms", "cache_hit",
    "error", "decision", "decided_by", "decided_at", "prompt_sha256", "sources", "answer",
  ]
  const rows = records.map((r) => {
    const d = decisionFor(r, decisions)
    return [
      r.record_id, r.created_at, r.provider, r.model, r.effort, r.purpose, (r.bdepts ?? []).join(" "),
      (r.finding_ids ?? []).join(" "), (r.draft_ids ?? []).join(" "), r.target, r.usage?.input_tokens,
      r.usage?.output_tokens, r.usage?.thinking_tokens, r.usage?.cache_read_tokens, r.cost_usd, r.latency_ms,
      r.cache_hit ? "yes" : "no", r.error, d.decision, d.by, d.at, r.prompt_sha256,
      (r.sources ?? []).map((s) => `${s.file.split("/").pop()}${s.page ? `#p${s.page}` : ""}`).join(" "), answerText(r),
    ].map(esc).join(",")
  })
  return [head.join(","), ...rows].join("\n")
}

export function downloadText(name: string, text: string, type = "text/csv") {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
}
