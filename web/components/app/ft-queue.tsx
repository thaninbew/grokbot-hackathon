"use client"

import type * as React from "react"

import { SearchIcon } from "lucide-react"

import { AttentionBadge, AttentionDot, TierChip } from "@/components/app/ft-bits"
import { LabelsHelp } from "@/components/app/ft-brand"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { BridgeView, DashboardSummary } from "@/lib/contract"
import { nameOf, photoOf, plainOf } from "@/lib/ft"
import { cn } from "@/lib/utils"

export type QueueFilter = "all" | "urgent" | "unfixed" | "other"

export function matchesFilter(v: BridgeView, f: QueueFilter): boolean {
  if (f === "all") return true
  if (f === "urgent") return v.attention === "POSSIBLE_CRITICAL"
  if (f === "unfixed") return v.attention === "WORSENED" || v.attention === "NOT_DONE"
  return v.attention === "NEW" || v.attention === "NONE"
}

function Figure({ n, label, className }: { n: React.ReactNode; label: string; className?: string }) {
  return (
    <div className="flex flex-col">
      <span className={cn("text-2xl font-bold tracking-tight tabular-nums", className)}>{n}</span>
      <span className="text-[0.6875rem] leading-tight text-muted-foreground">{label}</span>
    </div>
  )
}

function Thumb({ v, className }: { v: BridgeView; className?: string }) {
  const photo = photoOf(v)
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- small static local file
    <img src={photo.src} alt="" width={64} height={44} className={cn("shrink-0 rounded-lg object-cover", className)} />
  ) : (
    <span className={cn("shrink-0 rounded-lg bg-muted", className)} />
  )
}

export function FtQueue({
  all,
  bridges,
  summary,
  filter,
  onFilter,
  search,
  onSearch,
  selected,
  onSelect,
  compact,
  askSlot,
}: {
  all: BridgeView[]
  bridges: BridgeView[]
  summary: DashboardSummary
  filter: QueueFilter
  onFilter: (f: QueueFilter) => void
  search: string
  onSearch: (s: string) => void
  selected: string | null
  onSelect: (sn: string) => void
  compact: boolean
  askSlot?: React.ReactNode
}) {
  const urgent = all.filter((v) => v.attention === "POSSIBLE_CRITICAL").length
  const unfixed = all.filter((v) => v.attention === "WORSENED" || v.attention === "NOT_DONE").length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {compact ? (
        <>
          <div className="flex items-center justify-between px-3 pt-3 pb-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase">Bridges</span>
            <span className="font-mono text-xs text-muted-foreground">{bridges.length}</span>
          </div>
          {/* keep a chat filter visible (and clearable) while the rail is compact */}
          {askSlot ? <div className="px-1.5 pb-2">{askSlot}</div> : null}
        </>
      ) : (
        <div className="flex flex-col gap-3 px-4 pt-4 pb-2">
          <div className="flex items-end justify-between gap-2">
            <h1 className="text-lg font-semibold tracking-tight">Bridges to review</h1>
            <LabelsHelp className="-mr-2" />
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-foreground/[0.04] p-3">
            <Figure n={urgent} label="need a call today" className="text-critical-fg" />
            <Figure n={unfixed} label="have old problems unfixed" className="text-warning-fg" />
            <Figure n={`${summary.poor_bridges_unfunded}/${summary.poor_bridges_total}`} label="poor bridges, not in state plan" />
          </div>
          {((summary.extra?.nbi_watchlist ?? []) as unknown[]).length ? (
            <p className="-mt-1 px-1 text-[0.6875rem] text-muted-foreground">
              Plus {(summary.extra?.nbi_watchlist as unknown[]).length} bridges with no report here whose public NBI record says closed,
              shored, posted or rated 3 or lower. Ask the chat about them.
            </p>
          ) : null}
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Street, town or bridge number"
              aria-label="Search bridges"
            />
          </InputGroup>
          {askSlot}
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={filter}
            onValueChange={(v) => v && onFilter(v as QueueFilter)}
            aria-label="Show"
            className="w-full"
          >
            <ToggleGroupItem value="all" className="flex-1">All</ToggleGroupItem>
            <ToggleGroupItem value="urgent" className="flex-1">Urgent</ToggleGroupItem>
            <ToggleGroupItem value="unfixed" className="flex-1">Not fixed</ToggleGroupItem>
            <ToggleGroupItem value="other" className="flex-1">Other</ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {bridges.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <p className="text-sm text-muted-foreground">No bridges match.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onSearch("")
                onFilter("all")
              }}
            >
              Show all
            </Button>
          </div>
        ) : (
          <ul aria-label="Bridges" className={cn("flex flex-col pb-4", compact ? "gap-0.5 px-1.5" : "px-2")}>
            {bridges.map((v) => {
              const sn = v.bridge.structure_number
              const isSel = sn === selected
              if (compact) {
                return (
                  <li key={sn}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          onClick={() => onSelect(sn)}
                          aria-current={isSel}
                          className={cn(
                            "h-auto w-full items-center justify-start gap-2 rounded-lg px-1.5 py-1.5 text-left font-normal whitespace-normal",
                            isSel && "bg-foreground/[0.08]"
                          )}
                        >
                          <span className="relative">
                            <Thumb v={v} className="h-9 w-12" />
                            <span className="absolute -top-1 -right-1">
                              <AttentionDot attention={v.attention ?? "NONE"} />
                            </span>
                          </span>
                          <span className="line-clamp-2 min-w-0 flex-1 text-xs leading-tight font-medium">{nameOf(v)}</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="right">{plainOf(v)?.headline}</TooltipContent>
                    </Tooltip>
                  </li>
                )
              }
              return (
                <li key={sn}>
                  <Button
                    variant="ghost"
                    onClick={() => onSelect(sn)}
                    className="h-auto w-full items-center justify-start gap-3 rounded-xl px-2 py-2 text-left font-normal whitespace-normal"
                  >
                    <Thumb v={v} className="h-11 w-16" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[0.8125rem] font-semibold">{nameOf(v)}</span>
                      <span className="line-clamp-1 text-xs text-muted-foreground">
                        {v.bridge.town} · {plainOf(v)?.headline}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <TierChip priority={v.extra?.priority as { tier?: string; reason?: string } | undefined} />
                      <AttentionBadge attention={v.attention ?? "NONE"} className="shrink-0" />
                    </span>
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
