// "Ask the queue": the LLM proposes a typed query plan; this file decides and executes.
// NLW pattern: the model proposes, deterministic code validates and runs. The model never
// sees or filters the data; it only returns a plan made from the fields below.

import type { BridgeView } from "@/lib/contract"

type Kind = "enum" | "number" | "boolean" | "town" | "flag"
type Field = { kind: Kind; label: string; values?: readonly string[]; min?: number; max?: number; get: (v: BridgeView) => unknown }

type Priority = { tier?: string; route?: string }
const pri = (v: BridgeView) => ((v.extra?.priority ?? {}) as Priority)

export const FLAG_CODES = [
  "POSSIBLE_CRITICAL_FINDING",
  "RATING_FINDING_MISMATCH",
  "CRITICAL_NOT_IMMEDIATE",
  "INSPECTOR_NOTED_INCONSISTENCY",
  "WORK_DONE_PROBLEM_PERSISTS",
  "EXTRACTED_RATING_DIFFERS_FROM_NBI",
] as const

export const FIELDS: Record<string, Field> = {
  tier: { kind: "enum", label: "priority tier", values: ["P0", "P1", "P2", "P3"], get: (v) => pri(v).tier },
  route: {
    kind: "enum",
    label: "next-action route",
    values: ["READY_IN_HOUSE", "LATER_IN_HOUSE", "CONTRACTOR", "CAPITAL", "NEEDS_DETAIL"],
    get: (v) => pri(v).route,
  },
  attention: {
    kind: "enum",
    label: "attention",
    values: ["POSSIBLE_CRITICAL", "WORSENED", "NOT_DONE", "NEW", "NONE"],
    get: (v) => v.attention,
  },
  district: { kind: "enum", label: "MassDOT district (01 Western MA, 06 Greater Boston)", values: ["01", "06"], get: (v) => v.bridge.district },
  condition: { kind: "enum", label: "NBI condition (G good, F fair, P poor)", values: ["G", "F", "P"], get: (v) => v.bridge.condition },
  funding: {
    kind: "enum",
    label: "STIP funding match",
    values: ["NAMED", "POSSIBLY_RELATED", "NONE"],
    get: (v) => v.funding?.match_type,
  },
  town: { kind: "town", label: "town", get: (v) => v.bridge.town },
  lowest_rating: { kind: "number", label: "lowest NBI rating 0-9", min: 0, max: 9, get: (v) => v.bridge.lowest_rating },
  adt: { kind: "number", label: "average daily traffic", min: 0, max: 500000, get: (v) => v.bridge.adt },
  not_done_count: {
    kind: "number",
    label: "findings recommended before and still not done",
    min: 0,
    max: 100,
    get: (v) => v.status_counts?.REPEATED_NOT_DONE ?? 0,
  },
  nhs: { kind: "boolean", label: "on the National Highway System", get: (v) => v.bridge.nhs },
  contractor_needed: {
    kind: "boolean",
    label: "some work needs the district contractor",
    get: (v) => (v.crew_matches ?? []).some((c) => c.contractor_needed),
  },
  flag: { kind: "flag", label: "has consistency flag", values: FLAG_CODES, get: (v) => (v.flags ?? []).map((f) => f.code) },
}

export type Op = "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "has"
const OPS: Record<Kind, readonly Op[]> = {
  enum: ["eq", "neq", "in"],
  town: ["eq", "neq", "in"],
  number: ["eq", "neq", "lt", "lte", "gt", "gte"],
  boolean: ["eq"],
  flag: ["has"],
}

export type Filter = { field: string; op: Op; value: unknown }
export type Plan = { filters: Filter[]; needs_detail?: string | null; unsupported?: string | null }
export type Verdict = "READY" | "NEEDS_DETAIL" | "BLOCKED"
export type Checked = { verdict: Verdict; filters: Filter[]; reasons: string[]; question?: string }
export type AskQuery = { ask: string; sql: string; source: string; match: (v: BridgeView) => boolean }

export function townsOf(bridges: readonly BridgeView[]): string[] {
  return [...new Set(bridges.map((v) => v.bridge.town).filter((t): t is string => !!t))].sort()
}

// Schema text for the prompt, generated from FIELDS so the two never drift.
export function schemaForPrompt(towns: readonly string[]): string {
  return Object.entries(FIELDS)
    .map(([k, f]) => {
      const vals = f.kind === "town" ? towns.join(", ") : f.values?.join(" | ") ?? f.kind
      return `- ${k}: ${f.label}. values: ${vals}. ops: ${OPS[f.kind].join(", ")}`
    })
    .join("\n")
}

const list = (v: unknown) => (Array.isArray(v) ? v : [v])

export function validatePlan(raw: unknown, towns: readonly string[]): Checked {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as Plan).filters)) {
    return { verdict: "BLOCKED", filters: [], reasons: ["The model's proposal was not a valid query plan."] }
  }
  const plan = raw as Plan
  if (plan.unsupported) {
    return {
      verdict: "NEEDS_DETAIL",
      filters: [],
      reasons: [`Not in this data: ${plan.unsupported}.`],
      question: "Try tier, route, attention, district, town, condition, funding, rating, traffic, NHS, contractor or flags.",
    }
  }
  const reasons: string[] = []
  const out: Filter[] = []
  for (const f of plan.filters.slice(0, 8)) {
    const spec = FIELDS[f?.field]
    if (!spec) { reasons.push(`Unknown field "${String(f?.field)}".`); continue }
    if (!OPS[spec.kind].includes(f.op)) { reasons.push(`"${f.op}" is not allowed on ${f.field}.`); continue }
    if (spec.kind === "number") {
      const n = typeof f.value === "string" ? Number(f.value) : f.value
      if (typeof n !== "number" || !Number.isFinite(n) || n < (spec.min ?? 0) || n > (spec.max ?? Infinity)) {
        reasons.push(`${f.field} needs a number from ${spec.min} to ${spec.max}.`); continue
      }
      out.push({ ...f, value: n })
    } else if (spec.kind === "boolean") {
      if (typeof f.value !== "boolean") { reasons.push(`${f.field} must be true or false.`); continue }
      out.push(f)
    } else if (spec.kind === "town") {
      const vals = list(f.value).map((x) => towns.find((t) => t.toLowerCase() === String(x).trim().toLowerCase()))
      if (vals.some((x) => !x)) {
        return {
          verdict: "NEEDS_DETAIL",
          filters: [],
          reasons: [`Town not in this dataset: ${list(f.value).join(", ")}.`],
          question: `Towns with reports: ${towns.join(", ")}.`,
        }
      }
      out.push({ ...f, value: f.op === "in" ? vals : vals[0] })
    } else {
      const vals = list(f.value).map((x) => String(x).toUpperCase())
      if (!vals.every((x) => spec.values!.includes(x))) {
        reasons.push(`${f.field} must be one of ${spec.values!.join(", ")}.`); continue
      }
      out.push({ ...f, value: f.op === "in" ? vals : vals[0] })
    }
  }
  if (plan.filters.length > 8) reasons.push("Too many conditions (max 8).")
  if (reasons.length) return { verdict: "BLOCKED", filters: [], reasons }
  if (!out.length) {
    return {
      verdict: "NEEDS_DETAIL",
      filters: [],
      reasons: ["No conditions found."],
      question: plan.needs_detail || "What should the bridges have in common? For example: P0, no funding, District 1.",
    }
  }
  return { verdict: "READY", filters: out, reasons: [] }
}

function test(v: BridgeView, f: Filter): boolean {
  const x = FIELDS[f.field].get(v)
  switch (f.op) {
    case "eq": return x === f.value
    case "neq": return x !== f.value
    case "lt": return typeof x === "number" && x < (f.value as number)
    case "lte": return typeof x === "number" && x <= (f.value as number)
    case "gt": return typeof x === "number" && x > (f.value as number)
    case "gte": return typeof x === "number" && x >= (f.value as number)
    case "in": return (f.value as unknown[]).includes(x)
    case "has": return Array.isArray(x) && x.includes(f.value)
  }
}

const SYM: Record<Op, string> = { eq: "=", neq: "!=", lt: "<", lte: "<=", gt: ">", gte: ">=", in: "IN", has: "HAS" }

export function compile(ask: string, checked: Checked, source: string): AskQuery {
  const fs = checked.filters
  return {
    ask,
    source,
    sql: fs.map((f) => `${f.field} ${SYM[f.op]} ${Array.isArray(f.value) ? `(${f.value.join(", ")})` : String(f.value)}`).join(" AND "),
    match: (v) => fs.every((f) => test(v, f)),
  }
}

// Offline fallback: keyword rules, labeled as such in the UI. Used with no key or no network.
export function fallbackPlan(ask: string, towns: readonly string[]): Plan {
  const q = ask.toLowerCase()
  const fs: Filter[] = []
  const tier = q.match(/\bp([0-3])\b/)
  if (tier) fs.push({ field: "tier", op: "eq", value: `P${tier[1]}` })
  if (/\bcritical\b/.test(q) && !tier) fs.push({ field: "attention", op: "eq", value: "POSSIBLE_CRITICAL" })
  if (/not done|never done|repeated/.test(q)) fs.push({ field: "not_done_count", op: "gte", value: 1 })
  if (/no (stip|funding)|unfunded/.test(q)) fs.push({ field: "funding", op: "eq", value: "NONE" })
  if (/district 1|western/.test(q)) fs.push({ field: "district", op: "eq", value: "01" })
  if (/district 6|greater boston/.test(q)) fs.push({ field: "district", op: "eq", value: "06" })
  if (/\bpoor\b/.test(q)) fs.push({ field: "condition", op: "eq", value: "P" })
  if (/contractor/.test(q)) fs.push({ field: "contractor_needed", op: "eq", value: true })
  if (/\bnhs\b|interstate|highway system/.test(q)) fs.push({ field: "nhs", op: "eq", value: true })
  if (/busy|heavy traffic/.test(q)) fs.push({ field: "adt", op: "gt", value: 30000 })
  const ts = towns.filter((t) => q.includes(t.toLowerCase()))
  if (ts.length) fs.push({ field: "town", op: "in", value: ts })
  return { filters: fs }
}
