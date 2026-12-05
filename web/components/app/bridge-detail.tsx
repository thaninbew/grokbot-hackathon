"use client"

import { CheckIcon, FileTextIcon, LinkIcon, XIcon } from "lucide-react"

import { AISurface } from "@/components/app/ai"
import { BridgeId, FlagBadge } from "@/components/app/flag"
import type { Decision } from "@/components/app/bridge-queue"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { Separator } from "@/components/ui/separator"
import { bin, scoreFor, type Bridge, type Mode } from "@/lib/bridges"
import { cn } from "@/lib/utils"

function finding(b: Bridge, mode: Mode): string {
  const rating = `Lowest component rated ${b.lowest} of 9.`
  if (mode === "storm" && b.overWater) return `Crosses water, so flood exposure raises its rank. ${rating}`
  if (b.flag === "critical") return `${rating} Poor condition on a route carrying ${b.adt.toLocaleString()} vehicles a day.`
  if (b.flag === "watch") return `${rating} Fair condition; recheck at the next cycle.`
  return `${rating} No action needed.`
}

const SOURCE = "NBI 2025 · organizer dataset"

export function BridgeDetail({
  bridge: b,
  mode,
  decision,
  onDecide,
  className,
}: {
  bridge: Bridge
  mode: Mode
  decision: Decision | undefined
  onDecide: (d: Decision) => void
  className?: string
}) {
  const score = scoreFor(b, mode)
  return (
    <aside aria-label="Bridge detail" className={cn("glass z-10 flex min-h-0 flex-col rounded-2xl", className)}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <FlagBadge flag={b.flag} />
            <BridgeId id={bin(b.id)} className="text-xs text-muted-foreground" />
            {mode === "storm" ? <Badge variant="signal" className="ml-auto">Storm</Badge> : null}
          </div>
          <h3 className="text-lg font-semibold tracking-tight">{b.carries}</h3>
          <p className="text-[0.8125rem] text-muted-foreground">
            over {b.over} · {b.town}
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-2">
          {[
            [`${b.lowest}/9`, "Lowest rating"],
            [`${Math.round(b.adt / 1000)}k`, "Daily traffic"],
            [String(b.built), "Built"],
          ].map(([v, k]) => (
            <div key={k} className="rounded-lg bg-muted/70 px-2.5 py-2">
              <dd className="font-mono text-[0.9375rem] font-medium">{v}</dd>
              <dt className="text-[0.6875rem] text-muted-foreground">{k}</dt>
            </div>
          ))}
        </dl>

        <AISurface title={mode === "storm" ? "Storm finding" : "Agent finding"} className="gap-2.5 p-4">
          <p className="text-[0.8125rem] leading-relaxed">
            {finding(b, mode)}{" "}
            <HoverCard openDelay={150}>
              <HoverCardTrigger asChild>
                <Badge variant="outline" className="cursor-default font-mono" tabIndex={0}>
                  <LinkIcon data-icon="inline-start" aria-hidden="true" />
                  NBI
                </Badge>
              </HoverCardTrigger>
              <HoverCardContent className="w-64 text-xs">
                <p className="font-semibold">National Bridge Inventory</p>
                <p className="mt-1 text-muted-foreground">Items 58 to 62, lowest of deck, superstructure, substructure, culvert.</p>
                <p className="mt-2 font-mono text-muted-foreground">{b.id}</p>
              </HoverCardContent>
            </HoverCard>
          </p>
          <p className="flex items-center justify-between text-xs text-muted-foreground">
            Priority
            <span className="font-mono text-foreground">{score.toFixed(2)}</span>
          </p>
        </AISurface>

        <section className="flex flex-col">
          <h4 className="pb-1 text-xs font-medium text-muted-foreground">Evidence</h4>
          {[
            ["Condition ratings", SOURCE],
            ["Traffic count", `ADT ${b.adt.toLocaleString()}`],
            ...(mode === "storm" ? [["Flood exposure", b.overWater ? "Crosses water" : "No water crossing"]] : []),
          ].map(([label, meta], i) => (
            <div key={label}>
              {i > 0 ? <Separator /> : null}
              <div className="flex items-center gap-2 py-2 text-[0.8125rem]">
                <FileTextIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span>{label}</span>
                <span className="ml-auto truncate font-mono text-xs text-muted-foreground">{meta}</span>
              </div>
            </div>
          ))}
        </section>
      </div>
      <div className="flex gap-2 border-t border-border/60 p-3">
        <Button className="flex-1" onClick={() => onDecide("approved")} disabled={decision === "approved"}>
          <CheckIcon data-icon="inline-start" aria-hidden="true" />
          {decision === "approved" ? "Approved" : "Approve"}
        </Button>
        <Button variant="outline" className="flex-1" onClick={() => onDecide("rejected")} disabled={decision === "rejected"}>
          <XIcon data-icon="inline-start" aria-hidden="true" />
          Reject
        </Button>
      </div>
    </aside>
  )
}
