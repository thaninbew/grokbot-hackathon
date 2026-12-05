"use client"

import { ArrowRightIcon, BanknoteIcon, CalendarIcon, CheckIcon, ClockIcon, FileTextIcon, HardHatIcon, HistoryIcon, MinusIcon, SearchCheckIcon, TriangleAlertIcon, WrenchIcon, XIcon } from "lucide-react"
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"

import { AiNote } from "@/components/app/audit-trail"
import { SourceLink, StatusBadge, TierChip } from "@/components/app/ft-bits"
import { FtHindsight } from "@/components/app/ft-hindsight"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { BridgeView, Comparison, Draft, Finding, Flag, WorkOrder } from "@/lib/contract"
import {
  DRAFT_ACTION,
  DRAFT_KIND,
  STATUS_ORDER,
  findingIndex,
  monthYear,
  photoOf,
  plainOf,
  sourceHref,
  type PlainProblem,
  type LogEntry,
  type PlainStat,
  hindsightOf,
} from "@/lib/ft"
import { cn } from "@/lib/utils"

const STAT_ICON = { alert: TriangleAlertIcon, history: HistoryIcon, clock: ClockIcon, banknote: BanknoteIcon } as const
const TONE_TEXT: Record<string, string> = {
  critical: "text-critical-fg",
  warning: "text-warning-fg",
  success: "text-success-fg",
}

function StatTile({ s }: { s: PlainStat }) {
  const Icon = STAT_ICON[s.icon]
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-foreground/[0.04] p-3">
      <Icon className={cn("size-4", s.tone ? TONE_TEXT[s.tone] : "text-muted-foreground")} aria-hidden="true" />
      <span className={cn("text-xl leading-tight font-bold tracking-tight tabular-nums", s.tone && TONE_TEXT[s.tone])}>
        {s.value}
      </span>
      <span className="text-xs leading-tight text-muted-foreground">{s.label}</span>
    </div>
  )
}

function Section({ title, icon: Icon, children, className }: { title: string; icon: React.ElementType; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-3 border-t px-5 py-5", className)}>
      <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  )
}

const DOT: Record<string, string> = {
  report: "bg-foreground",
  work: "bg-success",
  related: "bg-muted-foreground",
  pending: "border-2 border-muted-foreground bg-background",
}

function Timeline({ p }: { p: PlainProblem }) {
  const events = p.timeline
  if (events.length < 2 && !p.waiting) return null
  const stillOpen = !p.fixed_since_first
  return (
    <ol className="flex flex-wrap items-start gap-y-2 pt-1">
      {events.map((e, i) => (
        <li key={i} className="flex items-start">
          <div className="flex w-[5.5rem] flex-col gap-1">
            <span className="flex items-center">
              <span className={cn("size-2.5 shrink-0 rounded-full", DOT[e.kind])} />
              {i < events.length - 1 || stillOpen ? <span className="mx-1 h-px flex-1 bg-border" /> : null}
            </span>
            <span className="text-[0.6875rem] font-medium">{monthYear(e.date)}</span>
            <span className="line-clamp-2 text-[0.6875rem] leading-tight text-muted-foreground">
              {e.kind === "report" ? e.text : e.text.replace(/ \(WO-[^)]+\)/, "")}
            </span>
          </div>
        </li>
      ))}
      {stillOpen ? (
        <li className="flex w-[5.5rem] flex-col gap-1">
          <span className="size-2.5 rounded-full bg-warning" />
          <span className="text-[0.6875rem] font-medium">Today</span>
          <span className="text-[0.6875rem] leading-tight text-muted-foreground">Still waiting</span>
        </li>
      ) : null}
    </ol>
  )
}

function FlagNotes({ flags }: { flags: Flag[] }) {
  const explained = flags.filter((fl) => fl.explanation)
  if (!explained.length) return null
  return (
    <div className="flex flex-col gap-1.5">
      {explained.map((fl, i) => (
        <AiNote key={i} text={fl.explanation ?? ""} recordId={fl.audit_record_id} />
      ))}
    </div>
  )
}

function ProblemRow({ p, flags }: { p: PlainProblem; flags: Flag[] }) {
  const repeated = p.status !== "NEW" && p.status !== "NO_PRIOR_REPORT"
  return (
    <li className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={p.tone}>
          {p.tone === "critical" ? <TriangleAlertIcon data-icon="inline-start" aria-hidden="true" /> : null}
          {p.tag}
        </Badge>
        {p.waiting ? (
          <span className={cn("flex items-center gap-1 text-xs font-semibold", repeated ? "text-warning-fg" : "text-muted-foreground")}>
            <ClockIcon className="size-3.5" aria-hidden="true" /> Waiting {p.waiting}
          </span>
        ) : null}
      </div>
      <p className="text-[0.9375rem] leading-snug font-medium">{p.problem}</p>
      {p.why ? <p className="text-sm text-muted-foreground">{p.why}</p> : null}
      <FlagNotes flags={flags.filter((fl) => fl.finding_id === p.finding_id)} />
      <p className="flex gap-1.5 text-[0.8125rem] leading-snug">
        <HistoryIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>{p.history}</span>
      </p>
      {repeated ? <Timeline p={p} /> : null}
      {p.source ? <SourceLink source={{ ...p.source, quote: `Inspector wrote: “${p.inspector_words}”` }} /> : null}
    </li>
  )
}

// ------------------------------------------------------------------ engineers ---------

const chartConfig = {
  deck: { label: "Deck (road surface)", color: "var(--chart-1)" },
  superstructure: { label: "Beams", color: "var(--warning)" },
  substructure: { label: "Supports", color: "var(--muted-foreground)" },
} satisfies ChartConfig

function RatingChart({ v }: { v: BridgeView }) {
  const data = (v.rating_history ?? [])
    .filter((p) => p.nbi_year >= 2010)
    .map((p) => ({
      year: p.nbi_year,
      deck: Number(p.ratings?.deck) || null,
      superstructure: Number(p.ratings?.superstructure) || null,
      substructure: Number(p.ratings?.substructure) || null,
    }))
  if (data.length < 2) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">Condition ratings over time</p>
      <p className="text-xs text-muted-foreground">
        Federal inspectors score each main part of the bridge from 0 (failed) to 9 (excellent). Below the dashed line
        (4 or lower) a part counts as Poor.
      </p>
      <ChartContainer config={chartConfig} className="aspect-auto h-32 w-full">
        <LineChart data={data} margin={{ left: -28, right: 4, top: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="year" tickLine={false} axisLine={false} fontSize={10} />
          <YAxis domain={[2, 9]} ticks={[3, 5, 7, 9]} tickLine={false} axisLine={false} fontSize={10} />
          <ReferenceLine y={4.5} stroke="var(--critical)" strokeDasharray="4 4" />
          <ChartTooltip content={<ChartTooltipContent />} />
          {Object.keys(chartConfig).map((k) => (
            <Line key={k} dataKey={k} type="stepAfter" stroke={`var(--color-${k})`} strokeWidth={2} dot={false} isAnimationActive={false} />
          ))}
        </LineChart>
      </ChartContainer>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {Object.entries(chartConfig).map(([k, c]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded" style={{ background: c.color }} />
            {c.label}
          </span>
        ))}
      </div>
    </div>
  )
}

function Cell({ label, f }: { label: string; f: Finding | undefined }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[0.6875rem] font-medium text-muted-foreground uppercase">{label}</span>
      {f ? (
        <>
          <span className="text-xs leading-snug">{f.description}</span>
          <span className="text-[0.6875rem] text-muted-foreground">
            {f.severity} · {f.urgency}
            {f.qty != null ? ` · ${f.qty} ${f.qty_unit}` : ""}
          </span>
        </>
      ) : (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <MinusIcon className="size-3" aria-hidden="true" /> Not listed
        </span>
      )}
    </div>
  )
}

function ComparisonRow({ c, idx, wos, prevDate, curDate }: { c: Comparison; idx: Record<string, Finding>; wos: Record<string, WorkOrder>; prevDate?: string | null; curDate?: string | null }) {
  const cur = c.current_finding_id ? idx[c.current_finding_id] : undefined
  const prev = c.prior_finding_id ? idx[c.prior_finding_id] : undefined
  const done = (c.matched_work_order_ids ?? []).map((id) => wos[id]).filter(Boolean)
  const related = ((c.extra?.related_work_order_ids as string[] | undefined) ?? []).map((id) => wos[id]).filter(Boolean)
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-2">
        <StatusBadge status={c.status} />
        <span className="text-xs text-muted-foreground">{(cur ?? prev)?.element}</span>
        {c.similarity ? <span className="ml-auto text-[0.6875rem] text-muted-foreground">{Math.round(c.similarity)}% same wording</span> : null}
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-start gap-2">
        <Cell label={prevDate ? monthYear(prevDate) : "Earlier"} f={prev} />
        <ArrowRightIcon className="mt-4 size-3 text-muted-foreground" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[0.6875rem] font-medium text-muted-foreground uppercase">Repairs</span>
          {done.length ? (
            done.map((w) => (
              <span key={w.work_order_id} className="flex gap-1 text-xs leading-snug">
                <CheckIcon className="mt-0.5 size-3 shrink-0 text-success-fg" aria-hidden="true" />
                {monthYear(w.date_opened)} · {w.work_type}
              </span>
            ))
          ) : c.prior_finding_id ? (
            <span className="flex gap-1 text-xs leading-snug text-muted-foreground">
              <XIcon className="mt-0.5 size-3 shrink-0" aria-hidden="true" /> None logged
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Not checked</span>
          )}
          {related.map((w) => (
            <span key={w.work_order_id} className="text-[0.6875rem] text-muted-foreground">
              Related: {w.work_type} ({monthYear(w.date_opened)})
            </span>
          ))}
        </div>
        <ArrowRightIcon className="mt-4 size-3 text-muted-foreground" aria-hidden="true" />
        <Cell label={curDate ? monthYear(curDate) : "Latest"} f={cur} />
      </div>
      {cur?.source ? <SourceLink source={cur.source} /> : prev?.source ? <SourceLink source={prev.source} /> : null}
    </li>
  )
}

// ------------------------------------------------------------------ page ---------

/** Full-screen bridge page. The right column reserves space at the top for the map card, which the screen
 * positions over `#ft-map-slot` (same size: MAP_CARD below). */
export const MAP_CARD = { w: 340, h: 240 }

export function FtDetail({
  view: v,
  decisions,
  onOpenDraft,
}: {
  view: BridgeView
  decisions: Map<string, LogEntry>
  onOpenDraft: (d: Draft) => void
}) {
  const p = plainOf(v)
  const photo = photoOf(v)
  const idx = findingIndex(v)
  const wos = Object.fromEntries((v.work_orders ?? []).map((w) => [w.work_order_id, w]))
  const drafts = v.drafts ?? []
  const draftById = Object.fromEntries(drafts.map((d) => [d.draft_id, d]))
  const reportHref = sourceHref(v.current_report?.source)
  const major = p?.problems.filter((x) => !x.minor) ?? []
  const minor = p?.problems.filter((x) => x.minor) ?? []
  const urgent = p?.problems.find((x) => x.tone === "critical")
  const card = hindsightOf(v)
  const comparisons = [...(v.comparisons ?? [])].sort((a, z) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(z.status))
  const checks = (v.flags ?? []).filter((f) => ["EXTRACTED_RATING_DIFFERS_FROM_NBI", "RATING_FINDING_MISMATCH", "INSPECTOR_NOTED_INCONSISTENCY", "URGENCY_SEVERITY_MISMATCH", "NO_RULE_FOR_FINDING"].includes(f.code))
  const flags = v.flags ?? []
  const fundTone = p?.funding.status === "in_plan" ? "success" : "warning"
  const aka = (p?.known_as ?? []).filter((n) => n !== p?.name)

  const photoFigure = photo ? (
    <figure className="relative overflow-hidden rounded-2xl border">
      {/* eslint-disable-next-line @next/next/no-img-element -- static local file */}
      <img src={photo.src} alt={`Satellite view of ${p?.name ?? "the bridge"}`} width={640} height={360} className="aspect-[16/9] w-full object-cover" />
      <figcaption className="absolute right-2 bottom-2 rounded bg-black/55 px-1.5 py-0.5 text-[0.625rem] text-white">{photo.credit}</figcaption>
    </figure>
  ) : null

  return (
    <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-5 py-8 md:px-10 xl:grid-cols-[minmax(0,1fr)_340px]">
      {/* main column */}
      <div className="flex min-w-0 flex-col">
        <div className="flex flex-col gap-5 pb-8">
          <div className="xl:hidden">{photoFigure}</div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-3xl leading-tight font-semibold tracking-tight md:text-4xl">{p?.name}</h1>
            {p && p.name !== p.official_name ? <p className="text-sm text-muted-foreground">{p.official_name}</p> : null}
            {aka.length ? <p className="text-sm text-muted-foreground">Also known as {aka.join(", ")}</p> : null}
            {(() => {
              const pr = v.extra?.priority as { tier?: string; reason?: string; rank?: number; route?: string } | undefined
              return pr?.tier ? (
                <p className="mt-1 text-[0.8125rem]">
                  <TierChip priority={pr} />{" "}
                  <span className="text-muted-foreground">
                    Rank {pr.rank ?? "—"} · {pr.tier} because {pr.reason}
                    {pr.route ? ` · next: ${pr.route.replaceAll("_", " ").toLowerCase()}` : ""}
                  </span>
                </p>
              ) : null
            })()}
            <p className="text-sm text-muted-foreground">
              {v.bridge.town} · Bridge {v.bridge.bdept} · {p?.facts.join(" · ")}
            </p>
          </div>

          {(() => {
            const tiles = p ? (
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {p.stats.map((s) => (
                  <StatTile key={s.icon} s={s} />
                ))}
              </div>
            ) : null
            const summary = (p?.summary ?? []).filter((s) => !urgent || !s.startsWith(urgent.problem))
            return card ? (
              <FtHindsight card={card} summary={summary} stats={p?.stats ?? []} />
            ) : (
              <>
                {urgent ? (
                  <Alert className="border-critical/30 bg-critical-tint text-critical-fg">
                    <TriangleAlertIcon aria-hidden="true" />
                    <AlertTitle>Needs attention today</AlertTitle>
                    <AlertDescription className="text-critical-fg">{urgent.problem}</AlertDescription>
                  </Alert>
                ) : null}
                {tiles}
                <div className="flex max-w-[44rem] flex-col gap-2 text-[1.0625rem] leading-relaxed">
                  {summary.map((s) => (
                    <p key={s}>{s}</p>
                  ))}
                </div>
              </>
            )
          })()}
        </div>

        <Section title="What needs fixing" icon={WrenchIcon} className="px-0">
          {major.length === 0 && minor.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing open on this bridge.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {major.map((x) => (
                <ProblemRow key={x.finding_id} p={x} flags={flags} />
              ))}
            </ul>
          )}
          {minor.length ? (
            <Accordion type="single" collapsible>
              <AccordionItem value="minor" className="border-b-0">
                <AccordionTrigger className="py-2 text-sm text-muted-foreground">
                  {minor.length} smaller upkeep item{minor.length > 1 ? "s" : ""}
                </AccordionTrigger>
                <AccordionContent>
                  <ul className="flex flex-col divide-y">
                    {minor.map((x) => (
                      <ProblemRow key={x.finding_id} p={x} flags={flags} />
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          ) : null}
        </Section>

        {p && p.steps.length ? (
          <Section title="What to do next" icon={CalendarIcon} className="px-0">
            <ol className="flex flex-col gap-4">
              {p.steps.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">{i + 1}</span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-[0.9375rem] leading-snug font-semibold">{s.text}</p>
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{s.when}.</span> {s.why}
                    </p>
                    {s.draft_ids.length ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {s.draft_ids.map((id) =>
                          draftById[id] ? (
                            <Button key={id} variant="outline" size="sm" onClick={() => onOpenDraft(draftById[id])}>
                              {decisions.get(id)?.action === "REJECTED" ? (
                                <XIcon aria-hidden="true" />
                              ) : decisions.has(id) ? (
                                <CheckIcon aria-hidden="true" />
                              ) : (
                                <FileTextIcon aria-hidden="true" />
                              )}
                              {decisions.has(id)
                                ? `${DRAFT_KIND[draftById[id].kind]} ${decisions.get(id)?.action === "REJECTED" ? "rejected" : "approved"}${decisions.get(id)?.reviewer ? ` by ${decisions.get(id)?.reviewer}` : ""}`
                                : DRAFT_ACTION[draftById[id].kind]}
                            </Button>
                          ) : null
                        )}
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        ) : null}

        {p && p.plan.length ? (
          <Section title="The plan" icon={HardHatIcon} className="px-0">
            <ul className="flex flex-col divide-y">
              {p.plan.map((r) => (
                <li key={r.work_type} className="flex flex-col gap-0.5 py-3 first:pt-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[0.9375rem] font-medium">{r.fix}</span>
                    <span className={cn("shrink-0 text-sm tabular-nums", r.cost.startsWith("$") ? "font-mono font-semibold" : "text-muted-foreground")} title={r.cost_detail}>
                      {r.cost}
                    </span>
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {r.who} · earliest {r.when}
                  </span>
                  {r.notes.length ? <span className="text-xs text-muted-foreground">{r.notes.join(" · ")}</span> : null}
                </li>
              ))}
            </ul>
            {p.plan_total ? (
              <p className="text-sm">
                <span className="font-medium">Priced so far: {p.plan_total.text}</span>
                <span className="text-muted-foreground"> ({p.plan_total.priced} of {p.plan_total.of} repairs; the rest need a quote)</span>
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Costs are rough ranges from MassDOT&apos;s 2026 bid results, not estimates. Crew dates come from the district&apos;s crew
              calendar. Contract work goes to an existing district contract or a competitive bid.
            </p>
          </Section>
        ) : null}

        <Accordion type="single" collapsible className="border-t">
          <AccordionItem value="eng" className="border-b-0">
            <AccordionTrigger className="text-sm">
              <span className="flex items-center gap-2">
                <SearchCheckIcon className="size-4 text-muted-foreground" aria-hidden="true" /> How Hindsight decided (for engineers)
              </span>
            </AccordionTrigger>
            <AccordionContent className="flex flex-col gap-5">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Hindsight lines up the <span className="font-medium text-foreground">{monthYear(v.prior_report?.inspection_date) || "previous"}</span> report
                with the <span className="font-medium text-foreground">{monthYear(v.current_report?.inspection_date)}</span> report, problem by
                problem. Two entries count as the same problem when they are on the same part of the bridge and at least 85% of the wording
                matches. It then checks the repair log for matching work in between. Each row reads left to right: before, repairs, after.
              </p>
              <ul className="flex flex-col divide-y">
                {comparisons.map((c, i) => (
                  <ComparisonRow key={i} c={c} idx={idx} wos={wos} prevDate={v.prior_report?.inspection_date} curDate={v.current_report?.inspection_date} />
                ))}
              </ul>
              <RatingChart v={v} />
              {checks.length ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-sm font-medium">Data checks</p>
                  <p className="text-xs text-muted-foreground">Places where the paperwork disagrees with itself or with federal records.</p>
                  <ul className="flex flex-col gap-1.5">
                    {checks.map((f, i) => (
                      <li key={i} className="flex flex-col gap-1">
                        <span className="flex gap-1.5 text-xs leading-snug">
                          <TriangleAlertIcon className="mt-0.5 size-3 shrink-0 text-warning-fg" aria-hidden="true" />
                          {f.plain_text}
                        </span>
                        {!f.finding_id && f.explanation ? <AiNote text={f.explanation} recordId={f.audit_record_id} /> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {drafts.length ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-sm font-medium">All draft paperwork</p>
                  <div className="flex flex-wrap gap-1.5">
                    {drafts.map((d) => (
                      <Button key={d.draft_id} variant="outline" size="sm" onClick={() => onOpenDraft(d)}>
                        <FileTextIcon aria-hidden="true" /> {d.title}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        <p className="pt-4 pb-10 text-xs text-muted-foreground">
          Inspection findings, work orders and crews are simulated hackathon data. Ratings, prices and funding are public records.
        </p>
      </div>

      {/* side column: the map card sits over #ft-map-slot. The column is capped at the screen height (leaving
          room for the chat button); whatever does not fit under the map scrolls inside it. */}
      <aside className="hidden flex-col gap-4 xl:sticky xl:top-8 xl:flex xl:max-h-[calc(100svh-49px-8.5rem)] xl:self-start">
        <div id="ft-map-slot" style={{ height: MAP_CARD.h }} className="shrink-0 rounded-2xl bg-muted" aria-hidden="true" />
        <div className="-mr-2 flex min-h-0 flex-col gap-4 overflow-y-auto pr-2 [scrollbar-width:thin] [&>*]:shrink-0">
          {photoFigure}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-2xl bg-foreground/[0.04] p-4 text-sm">
            <dt className="text-muted-foreground">Latest inspection</dt>
            <dd>{p?.inspected}</dd>
            <dt className="text-muted-foreground">Previous</dt>
            <dd>{monthYear(v.prior_report?.inspection_date) || "None on file"}</dd>
            <dt className="text-muted-foreground">Owner</dt>
            <dd>{v.bridge.owner ?? "Not in the data"}</dd>
            <dt className="text-muted-foreground">Funding</dt>
            <dd>
              <Badge variant={fundTone}>{p?.funding.label}</Badge>
            </dd>
          </dl>
          {p?.funding.detail ? (
            <p className="text-xs text-muted-foreground">
              STIP project {p.funding.project_id}: {p.funding.detail}
            </p>
          ) : null}
          {reportHref ? (
            <Button asChild variant="outline">
              <a href={reportHref} target="_blank" rel="noreferrer">
                <FileTextIcon aria-hidden="true" /> Open the inspection report
              </a>
            </Button>
          ) : null}
        </div>
      </aside>
    </div>
  )
}
