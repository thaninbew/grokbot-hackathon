"use client"

import { BanknoteIcon, CalendarClockIcon, FileTextIcon, HardHatIcon } from "lucide-react"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"

import { AiNote, AuditButton } from "@/components/app/audit-trail"
import { AttentionBadge, SourceLink, StatusBadge } from "@/components/app/ft-bits"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { BridgeView, Comparison, Draft, Flag } from "@/lib/contract"
import { DRAFT_KIND, STATUS_ORDER, findingIndex, money, sourceHref } from "@/lib/ft"
import { cn } from "@/lib/utils"

const CONDITION = { G: "Good", F: "Fair", P: "Poor" } as const

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate font-mono text-[0.8125rem] font-medium">{value}</span>
    </div>
  )
}

const chartConfig = {
  deck: { label: "Deck", color: "var(--chart-1)" },
  superstructure: { label: "Super", color: "var(--warning)" },
  substructure: { label: "Sub", color: "var(--muted-foreground)" },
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
      <span className="text-xs text-muted-foreground">NBI ratings (0–9)</span>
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

function FlagNotes({ flags }: { flags: Flag[] }) {
  const explained = flags.filter((fl) => fl.explanation)
  if (!explained.length) return null
  return (
    <div className="flex flex-col gap-1.5">
      {explained.map((fl, i) => (
        <AiNote key={i} label={fl.plain_text} text={fl.explanation ?? ""} recordId={fl.audit_record_id} />
      ))}
    </div>
  )
}

function FindingRow({ c, idx, flags }: { c: Comparison; idx: ReturnType<typeof findingIndex>; flags: Flag[] }) {
  const f = idx[c.current_finding_id ?? c.prior_finding_id ?? ""]
  if (!f) return null
  const showNotes = (c.change_notes ?? []).filter((n) => !n.startsWith("Same as") && !n.startsWith("No earlier"))
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex items-center gap-2">
        <StatusBadge status={c.status} />
        {f.severity ? (
          <Badge variant={f.severity === "Critical" ? "critical" : "outline"}>
            {f.severity} · {f.urgency}
          </Badge>
        ) : null}
      </div>
      <p className="text-[0.8125rem]">
        <span className="font-medium">{f.element}: </span>
        {f.description}
        {f.qty != null ? <span className="font-mono text-muted-foreground"> ({f.qty} {f.qty_unit})</span> : null}
      </p>
      {showNotes.length ? <p className="text-xs font-medium">{showNotes.join(" · ")}</p> : null}
      {c.work_order_note && c.status !== "RESOLVED" ? (
        <p className="text-xs text-muted-foreground">{c.work_order_note}</p>
      ) : null}
      <FlagNotes flags={flags.filter((fl) => fl.finding_id === f.finding_id)} />
      {f.source ? <SourceLink source={f.source} /> : null}
    </li>
  )
}

export function FtDetail({
  view: v,
  approved,
  onOpenDraft,
  className,
}: {
  view: BridgeView
  approved: Set<string>
  onOpenDraft: (d: Draft) => void
  className?: string
}) {
  const b = v.bridge
  const idx = findingIndex(v)
  const drafts = v.drafts ?? []
  const draftById = Object.fromEntries(drafts.map((d) => [d.draft_id, d]))
  const comparisons = [...(v.comparisons ?? [])].sort(
    (a, z) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(z.status)
  )
  const uniq = <T extends { work_type?: string | null }>(xs: T[]) => xs.filter((x, i) => xs.findIndex((y) => y.work_type === x.work_type) === i)
  const prices = uniq(v.prices ?? [])
  const crews = uniq(v.crew_matches ?? [])
  const reportHref = sourceHref(v.current_report?.source)
  const flags = v.flags ?? []
  const fundingTone = v.funding?.match_type === "NAMED" ? "success" : v.funding?.match_type === "POSSIBLY_RELATED" ? "warning" : "critical"

  return (
    <aside aria-label="Bridge detail" className={cn("glass z-10 flex min-h-0 flex-col rounded-2xl", className)}>
      <div className="flex flex-col gap-3 p-4 pb-2">
        <div className="flex items-center gap-2">
          <AttentionBadge attention={v.attention ?? "NONE"} />
          <span className="font-mono text-xs text-muted-foreground">{b.bdept}</span>
          {reportHref ? (
            <Button asChild variant="ghost" size="sm" className="ml-auto h-7 px-2 text-xs">
              <a href={reportHref} target="_blank" rel="noreferrer">
                <FileTextIcon aria-hidden="true" /> Report
              </a>
            </Button>
          ) : null}
        </div>
        <div>
          <h3 className="text-lg leading-tight font-semibold tracking-tight">{b.facility_carried}</h3>
          <p className="text-[0.8125rem] text-muted-foreground">
            over {b.feature_intersected} · {b.town}
          </p>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <Stat label="Condition" value={b.condition ? CONDITION[b.condition] : "—"} />
          <Stat label="Daily traffic" value={b.adt?.toLocaleString() ?? "—"} />
          <Stat label="Inspected" value={v.current_report?.inspection_date ?? "—"} />
          <Stat label="Prior" value={v.prior_report?.inspection_date ?? "none"} />
        </div>
      </div>

      <Tabs defaultValue="next" className="min-h-0 flex-1 gap-0">
        <TabsList className="mx-4 grid grid-cols-4">
          <TabsTrigger value="next">Next</TabsTrigger>
          <TabsTrigger value="findings">Findings</TabsTrigger>
          <TabsTrigger value="plan">Plan</TabsTrigger>
          <TabsTrigger value="drafts">Drafts {drafts.length ? `(${drafts.length})` : ""}</TabsTrigger>
        </TabsList>

        <TabsContent value="next" className="min-h-0 overflow-y-auto px-4 pb-4">
          {(v.next_steps ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing open on this bridge.</p>
          ) : (
            <ol className="flex flex-col divide-y">
              {(v.next_steps ?? []).map((s) => (
                <li key={s.step_no} className="flex gap-3 py-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background">
                    {s.step_no}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-start gap-1">
                      <p className="flex-1 text-sm font-semibold">{s.action}</p>
                      <AuditButton recordId={s.audit_record_id} />
                    </div>
                    <p className="text-[0.8125rem] text-muted-foreground">{s.reason}</p>
                    {(() => {
                      const fl = flags.find((x) => x.explanation && x.finding_id && (s.finding_ids ?? []).includes(x.finding_id))
                      return fl ? <AiNote label="Why flagged:" text={fl.explanation ?? ""} recordId={fl.audit_record_id} /> : null
                    })()}
                    {(s.evidence ?? []).slice(0, 1).map((e, i) => (
                      <SourceLink key={i} source={e} />
                    ))}
                    {(s.draft_ids ?? []).length ? (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {(s.draft_ids ?? []).map((id) =>
                          draftById[id] ? (
                            <Button key={id} variant="outline" size="sm" className="h-7 text-xs" onClick={() => onOpenDraft(draftById[id])}>
                              <FileTextIcon aria-hidden="true" />
                              {DRAFT_KIND[draftById[id].kind]}
                              {approved.has(id) ? " · approved" : ""}
                            </Button>
                          ) : null
                        )}
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </TabsContent>

        <TabsContent value="findings" className="min-h-0 overflow-y-auto px-4 pb-4">
          <div className="flex flex-col gap-3 pt-3">
            <RatingChart v={v} />
            <FlagNotes flags={flags.filter((fl) => !fl.finding_id)} />
          </div>
          <ul className="flex flex-col divide-y">
            {comparisons.map((c, i) => (
              <FindingRow key={i} c={c} idx={idx} flags={flags} />
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="plan" className="min-h-0 overflow-y-auto px-4 pb-4">
          <section className="flex flex-col gap-1.5 py-3">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase">
              <BanknoteIcon className="size-3.5" aria-hidden="true" /> Funding
            </h4>
            <div className="flex items-start gap-2">
              <Badge variant={fundingTone}>
                {v.funding?.match_type === "NAMED" ? "In STIP" : v.funding?.match_type === "POSSIBLY_RELATED" ? "Maybe" : "Unfunded"}
              </Badge>
              <p className="text-[0.8125rem]">{v.funding?.plain_text}</p>
            </div>
            {(v.funding?.projects ?? []).slice(0, 2).map((p) => (
              <div key={p.project_id} className="flex flex-col gap-0.5 rounded-lg bg-foreground/[0.04] p-2">
                <p className="text-xs">
                  <span className="font-mono">{p.project_id}</span> · {p.description}
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {money(p.total_programmed_funds)} programmed · {String((p.extra?.years as number[] | undefined)?.join(", ") ?? p.year)}
                </p>
                {p.source ? <SourceLink source={p.source} /> : null}
              </div>
            ))}
          </section>
          <Separator />
          <section className="flex flex-col gap-2 py-3">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase">
              <BanknoteIcon className="size-3.5" aria-hidden="true" /> Planning prices
            </h4>
            {prices.length === 0 ? <p className="text-[0.8125rem] text-muted-foreground">No open repairs to price.</p> : null}
            {prices.map((p) => (
              <div key={p.finding_id} className="flex flex-col gap-0.5">
                <p className="text-[0.8125rem] font-medium">{p.work_type}</p>
                <p className="text-xs">{p.plain_text}</p>
                {p.basis_note ? <p className="text-xs text-muted-foreground">{p.basis_note}</p> : null}
                {(p.sources ?? []).slice(0, 1).map((s, i) => (
                  <SourceLink key={i} source={s} />
                ))}
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Planning-level, not an estimate.</p>
          </section>
          <Separator />
          <section className="flex flex-col gap-2 py-3">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase">
              <HardHatIcon className="size-3.5" aria-hidden="true" /> Crews
            </h4>
            {crews.map((c) => (
              <div key={c.finding_id} className="flex flex-col gap-0.5">
                <p className="text-[0.8125rem] font-medium">{c.work_type}</p>
                <p className="flex items-center gap-1.5 text-xs">
                  <CalendarClockIcon className="size-3.5" aria-hidden="true" />
                  {c.plain_text}
                  {c.est_hours_median ? <span className="text-muted-foreground"> · ~{c.est_hours_median} h</span> : null}
                </p>
                {(c.blockers ?? []).map((x) => (
                  <p key={x} className="text-xs text-muted-foreground">{x}</p>
                ))}
              </div>
            ))}
            {crews.length === 0 ? <p className="text-[0.8125rem] text-muted-foreground">No crew needed.</p> : null}
          </section>
        </TabsContent>

        <TabsContent value="drafts" className="min-h-0 overflow-y-auto px-4 pb-4">
          {drafts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No paperwork needed.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {drafts.map((d) => (
                <li key={d.draft_id}>
                  <Button
                    variant="ghost"
                    onClick={() => onOpenDraft(d)}
                    className="h-auto w-full justify-start gap-3 rounded-lg px-2 py-2.5 text-left font-normal"
                  >
                    <FileTextIcon className="text-muted-foreground" aria-hidden="true" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[0.8125rem] font-medium">{d.title}</span>
                      <span className="font-mono text-xs text-muted-foreground">{d.draft_id}</span>
                    </span>
                    {approved.has(d.draft_id) ? <Badge variant="success">Approved</Badge> : <Badge variant="outline">{DRAFT_KIND[d.kind]}</Badge>}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </aside>
  )
}
