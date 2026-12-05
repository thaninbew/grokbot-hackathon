"use client"

import { SearchIcon } from "lucide-react"

import { AttentionBadge } from "@/components/app/ft-bits"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
      <span className={cn("text-2xl font-semibold tracking-tight tabular-nums", className)}>{n}</span>
      <span className="text-xs leading-tight text-muted-foreground">{label}</span>
    </div>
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
  onSelect,
}: {
  all: BridgeView[]
  bridges: BridgeView[]
  summary: DashboardSummary
  filter: QueueFilter
  onFilter: (f: QueueFilter) => void
  search: string
  onSearch: (s: string) => void
  onSelect: (sn: string) => void
}) {
  const urgent = all.filter((v) => v.attention === "POSSIBLE_CRITICAL").length
  const unfixed = all.filter((v) => v.attention === "WORSENED" || v.attention === "NOT_DONE").length
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-4 px-5 pt-5 pb-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight">Bridges to review</h1>
          <p className="text-sm text-muted-foreground">
            {summary.reports_read} inspection reports read and checked against what was fixed since.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 border-y py-3">
          <Figure n={urgent} label="need a call today" className="text-critical-fg" />
          <Figure n={unfixed} label="have old problems still unfixed" className="text-warning-fg" />
          <Figure n={`${summary.poor_bridges_unfunded}/${summary.poor_bridges_total}`} label="poor bridges with no funding" />
        </div>
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search street, town or bridge number"
            aria-label="Search bridges"
          />
        </InputGroup>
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
      <div className="min-h-0 flex-1 overflow-y-auto">
        {bridges.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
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
          <ul aria-label="Bridges" className="flex flex-col px-3 pb-4">
            {bridges.map((v) => {
              const p = plainOf(v)
              const photo = photoOf(v)
              return (
                <li key={v.bridge.structure_number}>
                  <Button
                    variant="ghost"
                    onClick={() => onSelect(v.bridge.structure_number)}
                    className="h-auto w-full items-center justify-start gap-3 rounded-xl px-2 py-2.5 text-left font-normal whitespace-normal"
                  >
                    {photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- small static local file
                      <img src={photo.src} alt="" width={72} height={48} className="h-12 w-[72px] shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="h-12 w-[72px] shrink-0 rounded-lg bg-muted" />
                    )}
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-semibold">{nameOf(v)}</span>
                      <span className="line-clamp-1 text-[0.8125rem] text-muted-foreground">
                        {v.bridge.town} · {p?.headline}
                      </span>
                    </span>
                    <AttentionBadge attention={v.attention ?? "NONE"} className="shrink-0" />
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
