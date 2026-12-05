// Chat endpoint: answers questions about the bridges using Claude, grounded in the pipeline's dataset.
// The API key stays on the server (CLAUDE_API_KEY or ANTHROPIC_API_KEY in web/.env.local).
import { readFile } from "node:fs/promises"
import path from "node:path"

import type { BridgeView, Dataset } from "@/lib/contract"


const MODEL = "claude-sonnet-5-5"
const EFFORT = "low"

type Msg = { role: "user" | "assistant"; content: string }
type PlainLite = {
  name?: string
  headline?: string
  summary?: string[]
  no_follow_through_since?: string | null
  funding?: { label?: string; text?: string; project_id?: string | null }
  problems?: { tag: string; problem: string; history: string; waiting: string | null; minor: boolean; inspector_words: string | null; severity: string | null; urgency: string | null }[]
  steps?: { when: string; text: string; why: string }[]
  plan?: { fix: string; who: string; when: string; cost: string }[]
  plan_total?: { text: string; priced: number; of: number } | null
}

let cache: { data: Dataset; overview: string } | null = null

const ATT: Record<string, string> = {
  POSSIBLE_CRITICAL: "Urgent",
  WORSENED: "Getting worse",
  NOT_DONE: "Not fixed",
  NEW: "To schedule",
  NONE: "Minor only",
}

async function load() {
  if (cache) return cache
  const file = path.join(process.cwd(), "public", "data", "dataset.json")
  const data = JSON.parse(await readFile(file, "utf8")) as Dataset
  const s = data.summary
  const lines = (data.bridges ?? []).map((v) => {
    const p = (v.extra?.plain ?? {}) as PlainLite
    const b = v.bridge
    return [
      b.bdept,
      p.name ?? b.facility_carried,
      b.town,
      `label=${ATT[v.attention ?? "NONE"]}`,
      `priority=${(v.extra?.priority as { tier?: string; rank?: number; reason?: string } | undefined)?.tier ?? "?"} rank ${(v.extra?.priority as { rank?: number } | undefined)?.rank ?? "?"} (${(v.extra?.priority as { reason?: string } | undefined)?.reason ?? ""})`,
      `condition=${b.condition ?? "?"}`,
      `traffic=${b.adt ?? "?"}/day`,
      `built=${b.year_built ?? "?"}`,
      `inspected=${v.current_report?.inspection_date ?? "?"}`,
      `prior=${v.prior_report?.inspection_date ?? "none"}`,
      `no_follow_through_since=${p.no_follow_through_since ?? "n/a"}`,
      `funding=${p.funding?.label ?? "?"}${p.funding?.project_id ? ` (STIP ${p.funding.project_id})` : ""}`,
      `headline=${p.headline ?? ""}`,
      `problems=${(p.problems ?? []).filter((x) => !x.minor).map((x) => `${x.tag}: ${x.problem}`).join(" | ")}`,
    ].join("; ")
  })
  const overview = [
    `Dataset built ${s.generated_at}. ${s.notes?.join(" ") ?? ""}`,
    `Totals: ${s.reports_read} reports read, ${s.bridges_with_reports} bridges with reports, ${s.recommended_not_done} problems repeated with no repair, ${s.worsened} got worse, ${s.possible_critical} possibly critical findings, ${s.poor_bridges_unfunded} of ${s.poor_bridges_total} Poor bridges not named in the STIP.`,
    "",
    "BRIDGES (one per line, in priority order: P0 first, rank 1 first):",
    ...lines,
    "",
    "NO REPORT ON FILE (public NBI 2025 record only; these bridges have no inspection report in Hindsight, so they are not ranked, but their NBI record alone needs attention):",
    ...((s.extra?.nbi_watchlist ?? []) as { bdept: string; town: string; carries: string; adt: number; why: string }[]).map(
      (w) => `${w.bdept}; ${w.carries}; ${w.town}; traffic=${w.adt}/day; ${w.why}`
    ),
  ].join("\n")
  cache = { data, overview }
  return cache
}

function bridgeDetail(v: BridgeView): string {
  const p = (v.extra?.plain ?? {}) as PlainLite
  const b = v.bridge
  return [
    `SELECTED BRIDGE: ${b.bdept} — ${p.name ?? b.facility_carried}, ${b.town}. Owner ${b.owner}. Built ${b.year_built}. ${b.adt} vehicles/day. Condition ${b.condition}.`,
    `Latest inspection ${v.current_report?.inspection_date}; previous ${v.prior_report?.inspection_date ?? "none on file"}.`,
    `Summary: ${(p.summary ?? []).join(" ")}`,
    "Problems:",
    ...(p.problems ?? []).map(
      (x) => `- [${x.tag}${x.minor ? ", minor" : ""}] ${x.problem} History: ${x.history}${x.waiting ? ` Waiting ${x.waiting}.` : ""} Inspector wrote: "${x.inspector_words}" (${x.severity}, ${x.urgency}).`
    ),
    "Next steps:",
    ...(p.steps ?? []).map((x, i) => `${i + 1}. ${x.text} (${x.when}) — ${x.why}`),
    "Plan:",
    ...(p.plan ?? []).map((x) => `- ${x.fix}: ${x.who}, earliest ${x.when}, ${x.cost}`),
    p.plan_total ? `Priced total: ${p.plan_total.text} for ${p.plan_total.priced} of ${p.plan_total.of} repairs.` : "",
    `Funding: ${p.funding?.text ?? ""}`,
    "Recent work orders:",
    ...(v.work_orders ?? []).slice(0, 12).map((w) => `- ${w.date_opened} ${w.work_order_id} ${w.work_type} (${w.category}, ${w.status})`),
  ].join("\n")
}

const SYSTEM = `You are the assistant inside Hindsight, a tool that tracks whether bridge inspection recommendations in Massachusetts were actually followed through.

Rules:
- Answer only from the DATA below. If the answer is not in the data, say so plainly.
- Never invent numbers, dates, costs or bridge names. Copy them exactly from the data.
- Mention the bridge number (like B-16-061) every time you talk about a specific bridge; the app turns it into a link.
- Write for a general audience: short, plain sentences, no jargon (explain it if you must use it). Keep answers under 120 words unless asked for more. Use short bullet lists when listing bridges. No headings, no tables.
- Inspection findings, work orders and crews are simulated hackathon data; ratings, bid prices and the STIP funding plan are public records. Say so if someone asks whether the data is real.
- Hindsight labels: Urgent = inspector rated a problem Critical, used words like "load path compromised", or asked for Immediate action. Getting worse = same problem as last report but more serious, more urgent, >10% bigger, or that part's rating dropped. Not fixed = same problem, unchanged, no matching repair logged between the two inspections. Repaired, but back = a matching repair was logged but the problem was reported again. "Same problem" = same part of the bridge and at least 85% of the same wording. These labels come from fixed rules, not AI.
- Priority tiers (priority=P0..P3, rank 1 = handle first) also come from fixed rules (skills/bridge-priority/SKILL.md): P0 = act today (Critical, Immediate, critical wording, an NBI rating of 2 or lower, a closed or shored bridge, or posting required but not reflected in NBI); P1 = within weeks (ASAP, Severe, got worse, or recommended before and still not done); P2 = next maintenance cycle; P3 = routine. The bridge list below is in priority order. When someone asks which bridges to handle first, or about P0/P1, use these tiers and say the reason. If a reason says a repair was logged after the inspection, say it needs checking, not that it is fixed.
- The NO REPORT ON FILE list is separate: those bridges are not in the queue. Mention them when asked about bridges without reports, closed or shored bridges, or what Hindsight might be missing.
- You cannot send emails, approve drafts, or change data. Only mention this if the user asks you to do one of those things; then point them to the buttons on the bridge page.`

export async function POST(req: Request) {
  const key = process.env.CLAUDE_API_KEY ?? process.env.ANTHROPIC_API_KEY
  if (!key) return new Response("The chat needs CLAUDE_API_KEY in web/.env.local.", { status: 503 })

  let body: { messages?: Msg[]; selected?: string | null }
  try {
    body = await req.json()
  } catch {
    return new Response("Bad request", { status: 400 })
  }
  const messages = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
  if (!messages.length || messages[messages.length - 1].role !== "user") return new Response("No question", { status: 400 })

  const { data, overview } = await load()
  const selected = body.selected ? (data.bridges ?? []).find((v) => v.bridge.structure_number === body.selected) : undefined

  const system = [
    { type: "text", text: SYSTEM },
    { type: "text", text: `DATA\n${overview}`, cache_control: { type: "ephemeral" } },
    ...(selected ? [{ type: "text", text: `The user currently has this bridge open.\n${bridgeDetail(selected)}` }] : []),
  ]

  const upstream = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      stream: true,
      output_config: { effort: EFFORT },
      system,
      messages,
    }),
  })
  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "")
    console.error("anthropic error", upstream.status, detail.slice(0, 500))
    return new Response("The assistant is unavailable right now.", { status: 502 })
  }

  // Convert the SSE stream into plain text chunks.
  const reader = upstream.body.getReader()
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buf = ""
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          const events = buf.split("\n\n")
          buf = events.pop() ?? ""
          for (const ev of events) {
            const line = ev.split("\n").find((l) => l.startsWith("data: "))
            if (!line) continue
            try {
              const j = JSON.parse(line.slice(6))
              if (j.type === "content_block_delta" && j.delta?.type === "text_delta") controller.enqueue(encoder.encode(j.delta.text))
              if (j.type === "error") controller.enqueue(encoder.encode("\n\n(The assistant hit an error. Please try again.)"))
            } catch {
              /* partial line; ignore */
            }
          }
        }
      } finally {
        controller.close()
      }
    },
  })
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } })
}
