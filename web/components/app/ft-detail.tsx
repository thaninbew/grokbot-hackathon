"use client"

import {
  ArrowLeftIcon,
  BanknoteIcon,
  CalendarIcon,
  FileTextIcon,
  HardHatIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"

import { SourceLink, StatusBadge } from "@/components/app/ft-bits"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import type { BridgeView, Draft } from "@/lib/contract"
import { DRAFT_ACTION, DRAFT_KIND, STATUS_ORDER, findingIndex, photoOf, plainOf, sourceHref, type PlainProblem } from "@/lib/ft"
import { cn } from "@/lib/utils"

const chartConfig = {
  deck: { label: "Deck", color: "var(--chart-1)" },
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
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">Federal condition ratings, 0 (failed) to 9 (excellent)</span>
      <ChartContainer config={chartConfig} className="aspect-auto h-28 w-full">
        <LineChart data={data} margin={{ left: -28, right: 4, top: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="year" tickLine={false} axisLine={false} fontSize={10} />
          <YAxis domain={[2, 9]} ticks={[3, 5, 7, 9]} tickLine={false} axisLine={false} fontSize={10} />
          <ChartTooltip content={<ChartTooltipContent />} />
          {Object.keys(chartConfig).map((k) => (
            <Line key={k} dataKey={k} type="stepAfter" stroke={`var(--color-${k})`} strokeWidth={2} dot={false} isAnimationActive={false} />
          ))}
        </LineChart>
      </ChartContainer>
    </div>
  )
}

function Section({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t px-5 py-5">
      <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  )
}

function ProblemRow({ p }: { p: PlainProblem }) {
  return (
    <li className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
      <Badge variant={p.tone} className="mb-0.5">
        {p.tone === "critical" ? <TriangleAlertIcon data-icon="inline-start" aria-hidden="true" /> : null}
        {p.tag}
      </Badge>
      <p className="text-[0.9375rem] leading-snug font-medium">{p.problem}</p>
      {p.why ? <p className="text-sm text-muted-foreground">{p.why}</p> : null}
      {p.source ? <SourceLink source={{ ...p.source, quote: `Inspector wrote: “${p.inspector_words}”` }} /> : null}
    </li>
  )
}

export function FtDetail({
  view: v,
  approved,
  onOpenDraft,
  onBack,
}: {
  view: BridgeView
  approved: Set<string>
  onOpenDraft: (d: Draft) => void
  onBack: () => void
}) {
  const p = plainOf(v)
  const photo = photoOf(v)
  const idx = findingIndex(v)
  const drafts = v.drafts ?? []
  const draftById = Object.fromEntries(drafts.map((d) => [d.draft_id, d]))
  const reportHref = sourceHref(v.current_report?.source)
  const major = p?.problems.filter((x) => !x.minor) ?? []
  const minor = p?.problems.filter((x) => x.minor) ?? []
  const urgent = p?.problems.find((x) => x.tone === "critical")
  const comparisons = [...(v.comparisons ?? [])].sort(
    (a, z) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(z.status)
  )
  const fundTone = p?.funding.status === "in_plan" ? "success" : p?.funding.status === "maybe" ? "warning" : "critical"

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-3 py-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeftIcon aria-hidden="true" /> All bridges
        </Button>
        {reportHref ? (
          <Button asChild variant="ghost" size="sm" className="ml-auto">
            <a href={reportHref} target="_blank" rel="noreferrer">
              <FileTextIcon aria-hidden="true" /> Inspection report
            </a>
          </Button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-4 px-5 pb-5">
          {photo ? (
            <figure className="relative overflow-hidden rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element -- static local file */}
              <img src={photo.src} alt={`Satellite view of ${p?.name ?? "the bridge"}`} width={640} height={360} className="aspect-video w-full object-cover" />
              <figcaption className="absolute right-2 bottom-2 rounded bg-black/55 px-1.5 py-0.5 text-[0.625rem] text-white">
                {photo.credit}
              </figcaption>
            </figure>
          ) : null}
          <div className="flex flex-col gap-1">
            <h2 className="text-xl leading-tight font-semibold tracking-tight">{p?.name}</h2>
            <p className="text-sm text-muted-foreground">
              {v.bridge.town} · Bridge {v.bridge.bdept} · {p?.facts.join(" · ")}
            </p>
          </div>

          {urgent ? (
            <Alert className="border-critical/30 bg-critical-tint text-critical-fg">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>Needs attention today</AlertTitle>
              <AlertDescription className="text-critical-fg">{urgent.problem}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-col gap-2 text-[0.9375rem] leading-relaxed">
            {(p?.summary ?? []).filter((s) => !urgent || !s.startsWith(urgent.problem)).map((s) => (
              <p key={s}>{s}</p>
            ))}
          </div>
        </div>

        {p && p.steps.length ? (
          <Section title="What to do next" icon={CalendarIcon}>
            <ol className="flex flex-col gap-4">
              {p.steps.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">
                    {i + 1}
                  </span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[0.9375rem] leading-snug font-semibold">{s.text}</p>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{s.when}.</span> {s.why}
                    </p>
                    {s.draft_ids.length ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {s.draft_ids.map((id) =>
                          draftById[id] ? (
                            <Button key={id} variant="outline" size="sm" onClick={() => onOpenDraft(draftById[id])}>
                              <FileTextIcon aria-hidden="true" />
                              {approved.has(id) ? `${DRAFT_KIND[draftById[id].kind]} approved` : DRAFT_ACTION[draftById[id].kind]}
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

        <Section title="What needs fixing" icon={TriangleAlertIcon}>
          {major.length === 0 && minor.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing open on this bridge.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {major.map((x) => (
                <ProblemRow key={x.finding_id} p={x} />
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
                      <ProblemRow key={x.finding_id} p={x} />
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          ) : null}
        </Section>

        {p && p.plan.length ? (
          <Section title="The plan" icon={HardHatIcon}>
            <ul className="flex flex-col divide-y">
              {p.plan.map((r) => (
                <li key={r.work_type} className="flex flex-col gap-0.5 py-3 first:pt-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[0.9375rem] font-medium">{r.fix}</span>
                    <span className={cn("shrink-0 text-sm tabular-nums", r.cost.startsWith("$") ? "font-mono" : "text-muted-foreground")} title={r.cost_detail}>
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
                <span className="text-muted-foreground">
                  {" "}
                  ({p.plan_total.priced} of {p.plan_total.of} repairs; the rest need a quote)
                </span>
              </p>
            ) : null}
            <div className="flex items-start gap-2 rounded-lg bg-foreground/[0.04] p-3">
              <BanknoteIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <Badge variant={fundTone}>{p.funding.label}</Badge>
                <p className="text-sm">{p.funding.text}</p>
                {p.funding.detail ? (
                  <p className="text-xs text-muted-foreground">
                    Project {p.funding.project_id}: {p.funding.detail}
                  </p>
                ) : null}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Costs are rough ranges from MassDOT&apos;s 2026 bid results, not estimates. Crew dates come from the
              district&apos;s crew calendar.
            </p>
          </Section>
        ) : null}

        <Accordion type="single" collapsible className="border-t px-5">
          <AccordionItem value="eng" className="border-b-0">
            <AccordionTrigger className="text-sm">Details for engineers</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-4">
              <RatingChart v={v} />
              <ul className="flex flex-col divide-y">
                {comparisons.map((c, i) => {
                  const f = idx[c.current_finding_id ?? c.prior_finding_id ?? ""]
                  if (!f) return null
                  return (
                    <li key={i} className="flex flex-col gap-1 py-2.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={c.status} />
                        <span className="text-xs text-muted-foreground">
                          {f.element} · {f.severity} · {f.urgency}
                        </span>
                      </div>
                      <p className="text-[0.8125rem]">{f.description}</p>
                      {c.work_order_note && c.status !== "RESOLVED" ? (
                        <p className="text-xs text-muted-foreground">{c.work_order_note}</p>
                      ) : null}
                      {f.source ? <SourceLink source={f.source} /> : null}
                    </li>
                  )
                })}
              </ul>
              {drafts.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {drafts.map((d) => (
                    <Button key={d.draft_id} variant="outline" size="sm" onClick={() => onOpenDraft(d)}>
                      <FileTextIcon aria-hidden="true" /> {d.title}
                    </Button>
                  ))}
                </div>
              ) : null}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        <p className={cn("px-5 pt-2 pb-6 text-xs text-muted-foreground")}>
          Inspection findings, work orders and crews are simulated hackathon data. Ratings and funding are public records.
        </p>
      </div>
    </div>
  )
}
