"use client"

import { SparklesIcon, TriangleAlertIcon, XIcon } from "lucide-react"

import { AuditButton } from "@/components/app/audit-trail"
import { SourceLink } from "@/components/app/ft-bits"
import { Logo } from "@/components/app/ft-brand"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { modelName } from "@/lib/audit"
import { monthYear, type HindsightCard, type TimelineEvent } from "@/lib/ft"
import { cn } from "@/lib/utils"

const DOT: Record<TimelineEvent["kind"], string> = {
  report: "bg-foreground",
  work: "bg-success",
  related: "bg-muted-foreground",
  pending: "border-2 border-muted-foreground bg-background",
}

function label(e: TimelineEvent): string {
  if (e.kind !== "report") return e.text.replace(/ \(WO-[^)]+\)/, "")
  return e.text === "Reported again" ? "Reported again" : "Reported"
}

export function FtHindsight({ card, name, onClose, className }: { card: HindsightCard; name: string; onClose: () => void; className?: string }) {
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
    <section
      aria-label="Hindsight"
      className={cn(
        "glass flex flex-col gap-4 rounded-2xl p-5 shadow-xl animate-in fade-in-0 slide-in-from-bottom-3 duration-300 motion-reduce:animate-none",
        className
      )}
    >
      <header className="flex items-center gap-2">
        <Logo size={22} />
        <span className="text-sm font-semibold">Hindsight</span>
        <span className="min-w-0 truncate text-sm text-muted-foreground">{name}</span>
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close Hindsight" onClick={onClose}>
          <XIcon aria-hidden="true" />
        </Button>
      </header>

      <p className="text-[1.0625rem] leading-snug font-medium text-pretty">{card.text ?? card.headline}</p>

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

      {card.act_today || words ? (
        <div className="flex flex-col gap-2 border-t pt-3">
          {card.act_today ? (
            <div className="flex items-center gap-2">
              <Badge variant="critical" className="shrink-0">
                <TriangleAlertIcon data-icon="inline-start" aria-hidden="true" />
                Act today
              </Badge>
              {card.text ? <span className="min-w-0 text-sm">{card.headline}</span> : null}
            </div>
          ) : null}
          {words ? (
            <figure className="flex flex-col gap-1">
              <blockquote className="text-sm text-muted-foreground italic">Inspector wrote: “{words}”</blockquote>
              {card.urgent?.source ? <SourceLink source={card.urgent.source} /> : null}
            </figure>
          ) : null}
        </div>
      ) : null}

      {card.text && card.model ? (
        <footer className="-mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <SparklesIcon className="size-3.5" aria-hidden="true" />
          Written by Hindsight · {modelName(card.model)}
          <AuditButton recordId={card.audit_record_id} />
        </footer>
      ) : null}
    </section>
  )
}
