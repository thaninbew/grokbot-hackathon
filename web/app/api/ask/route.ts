// POST /api/ask  { ask }  ->  { source, plan, checked }
// The LLM only PROPOSES a plan; validatePlan() decides. Keys stay on the server.
// Provider: LLM_PROVIDER=anthropic (default, CLAUDE_API_KEY or ANTHROPIC_API_KEY in web/.env.local, optional ANTHROPIC_MODEL)
//           LLM_PROVIDER=xai       (XAI_API_KEY + GROK_MODEL, OpenAI-compatible)
// With no key, or on any failure, it falls back to keyword rules, labeled in the UI.

import { readFile } from "node:fs/promises"
import path from "node:path"

import { NextResponse } from "next/server"

import { fallbackPlan, schemaForPrompt, townsOf, validatePlan, type Plan } from "@/lib/ask"
import type { Dataset } from "@/lib/contract"

let towns: string[] | null = null
async function getTowns(): Promise<string[]> {
  if (!towns) {
    const raw = await readFile(path.join(process.cwd(), "public", "data", "dataset.json"), "utf8")
    towns = townsOf((JSON.parse(raw) as Dataset).bridges ?? [])
  }
  return towns
}

const cache = new Map<string, { source: string; plan: Plan }>()

function system(t: string[]): string {
  return `You turn a bridge engineer's question into a JSON query plan over a bridge queue.
You never answer the question, never rank, never invent data. Use ONLY these fields:
${schemaForPrompt(t)}

Return ONLY this JSON, no prose:
{"filters":[{"field":"...","op":"...","value":...}],"needs_detail":null,"unsupported":null}

Meaning hints:
- "act today", "most urgent", "top priority" -> tier eq P0. "within weeks" -> P1.
- "critical" -> attention eq POSSIBLE_CRITICAL (unless they say P0).
- "not done", "never fixed", "recommended but not done" -> not_done_count gte 1.
- "no funding", "unfunded", "not in the STIP" -> funding eq NONE.
- "needs a contract" -> contractor_needed eq true. "capital" -> route eq CAPITAL.
- "Western Mass" -> district 01. "Greater Boston" -> district 06. "poor" -> condition eq P.
- "busy" -> adt gt 30000 unless a number is given. "rating differs from NBI" -> flag has EXTRACTED_RATING_DIFFERS_FROM_NBI.
- Too vague: no filters, and a short question in "needs_detail".
- Asks about anything not in the fields (cost, crew names, dates, inspectors, weather): name it in "unsupported".`
}

function parseJson(text: string): Plan {
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Plan
}

async function callModel(ask: string, t: string[]): Promise<{ source: string; plan: Plan }> {
  const provider = process.env.LLM_PROVIDER ?? "anthropic"
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15000)
  try {
    if (provider === "xai") {
      const key = process.env.XAI_API_KEY, model = process.env.GROK_MODEL
      if (!key || !model) throw new Error("XAI_API_KEY or GROK_MODEL not set")
      const res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, temperature: 0, messages: [{ role: "system", content: system(t) }, { role: "user", content: ask }] }),
        signal: ctrl.signal,
      })
      if (!res.ok) throw new Error(`xAI HTTP ${res.status}`)
      const data = await res.json()
      return { source: `Grok (${model})`, plan: parseJson(data?.choices?.[0]?.message?.content ?? "") }
    }
    const key = (process.env.CLAUDE_API_KEY ?? process.env.ANTHROPIC_API_KEY), model = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5"
    if (!key) throw new Error("CLAUDE_API_KEY / ANTHROPIC_API_KEY not set")
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 400, system: system(t), messages: [{ role: "user", content: ask }] }),
      signal: ctrl.signal,
    })
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`)
    const data = await res.json()
    const text = (data?.content ?? []).map((c: { text?: string }) => c.text ?? "").join("")
    return { source: `Claude (${model})`, plan: parseJson(text) }
  } finally {
    clearTimeout(timer)
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const ask = typeof body?.ask === "string" ? body.ask.trim().slice(0, 300) : ""
  if (!ask) return NextResponse.json({ error: "Empty question" }, { status: 400 })
  const t = await getTowns()
  let hit = cache.get(ask.toLowerCase())
  if (!hit) {
    try {
      hit = await callModel(ask, t)
    } catch (e) {
      console.warn("[ask] model unavailable, using keyword rules:", (e as Error).message)
      hit = { source: "keyword rules (offline)", plan: fallbackPlan(ask, t) }
    }
    cache.set(ask.toLowerCase(), hit)
  }
  return NextResponse.json({ source: hit.source, plan: hit.plan, checked: validatePlan(hit.plan, t) })
}
