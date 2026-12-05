"use client"

import { TriangleAlertIcon } from "lucide-react"

import { SourceLink } from "@/components/app/ft-bits"
import { Badge } from "@/components/ui/badge"
import { monthYear, type HindsightCard, type PlainStat, type TimelineEvent } from "@/lib/ft"
import { cn } from "@/lib/utils"

const DOT: Record<TimelineEvent["kind"], string> = {
  report: "bg-foreground",
  work: "bg-success",
  related: "bg-muted-foreground",
  pending: "border-2 border-muted-foreground bg-background",
}

const TONE: Record<string, string> = {
  critical: "text-critical-fg",
  warning: "text-warning-fg",
  success: "text-success-fg",
}

function label(e: TimelineEvent): string {
  if (e.kind !== "report") return e.text.replace(/ \(WO-[^)]+\)/, "")
  return e.text === "Reported again" ? "Reported again" : "Reported"
}

export function FtHindsight({ card, summary, stats, className }: { card: HindsightCard; summary: string[]; stats: PlainStat[]; className?: string }) {
  const lastReport = card.timeline.map((e) => e.kind).lastIndexOf("report")
  const steps = [
    ...card.timeline.map((e, i) => ({
      when: monthYear(e.date),
      text: label(e),
      dot: card.act_today && i === lastReport ? "bg-critical" : DOT[e.kind],
    })),
    { when: "Today", text: "Still waiting", dot: "bg-warning" },
  ]
  const words = card.urgent?.inspector_words

  return (
    <div className={cn("animate-in fade-in-0 slide-in-from-bottom-3 duration-300 motion-reduce:animate-none", className)}>
      <section aria-label="Hindsight" className="flex flex-col gap-6 rounded-3xl border bg-card p-6 shadow-[0_10px_24px_-10px_color-mix(in_oklab,var(--signal)_45%,transparent)] md:p-7">
        <header className="flex items-center justify-between gap-3">
          <h2
            className="bg-clip-text text-[0.9375rem] font-semibold tracking-tight text-transparent"
            style={{ backgroundImage: "linear-gradient(90deg, var(--foreground) 0%, var(--foreground) 50%, color-mix(in oklab, var(--signal) 45%, var(--foreground)) 100%)" }}
          >
            Hindsight
          </h2>
          {card.act_today ? (
            <Badge variant="critical">
              <TriangleAlertIcon data-icon="inline-start" aria-hidden="true" />
              Act today
            </Badge>
          ) : null}
        </header>

        <div className="flex flex-col gap-2 text-[1.0625rem] leading-relaxed text-pretty">
          {summary.map((s) => (
            <p key={s}>{s}</p>
          ))}
        </div>

        {stats.length ? (
          <dl className="grid grid-cols-2 gap-y-4 border-y py-4 md:grid-cols-4 md:divide-x">
            {stats.map((s) => (
              <div key={s.icon} className="flex flex-col gap-0.5 md:px-4 md:first:pl-0">
                <dt className="order-2 text-xs leading-tight text-muted-foreground">{s.label}</dt>
                <dd className={cn("order-1 text-lg leading-tight font-semibold tracking-tight tabular-nums", s.tone && TONE[s.tone])}>{s.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        <ol className="grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((s, i) => (
            <li
              key={i}
              className="flex flex-col gap-1 animate-in fade-in-0 slide-in-from-left-2 fill-mode-both duration-300 motion-reduce:animate-none"
              style={{ animationDelay: `${300 + i * 250}ms` }}
            >
              <span className="flex items-center">
                <span className={cn("size-3 shrink-0 rounded-full", s.dot)} />
                {i < steps.length - 1 ? <span className="mx-1.5 h-px flex-1 bg-border" /> : null}
              </span>
              <span className="text-xs font-semibold">{s.when}</span>
              <span className="line-clamp-2 pr-2 text-xs leading-tight text-muted-foreground">{s.text}</span>
            </li>
          ))}
        </ol>

        {words ? (
          <figure className={cn("flex flex-col gap-1.5 border-l-2 pl-4", card.act_today ? "border-critical" : "border-border")}>
            {card.headline ? <p className="text-[0.9375rem] font-medium">{card.headline}</p> : null}
            <blockquote className="text-sm text-muted-foreground italic">Inspector wrote: “{words}”</blockquote>
            {card.urgent?.source ? <SourceLink source={card.urgent.source} /> : null}
          </figure>
        ) : null}
      </section>
    </div>
  )
}
