"use client"

import { SearchIcon } from "lucide-react"

import { AttentionBadge } from "@/components/app/ft-bits"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { BridgeView } from "@/lib/contract"
import { cn } from "@/lib/utils"

export type QueueFilter = "all" | "critical" | "repeated" | "new"

export function matchesFilter(v: BridgeView, f: QueueFilter): boolean {
  if (f === "all") return true
  if (f === "critical") return v.attention === "POSSIBLE_CRITICAL"
  if (f === "repeated") return v.attention === "WORSENED" || v.attention === "NOT_DONE"
  return v.attention === "NEW" || v.attention === "NONE"
}

function repeatedCount(v: BridgeView): number {
  const c = v.status_counts ?? {}
  return (c.REPEATED_NOT_DONE ?? 0) + (c.WORSENED ?? 0) + (c.REPEATED_WORK_LOGGED ?? 0)
}

export function FtQueue({
  bridges,
  filter,
  onFilter,
  search,
  onSearch,
  selected,
  onSelect,
  className,
  flat,
}: {
  bridges: BridgeView[]
  filter: QueueFilter
  onFilter: (f: QueueFilter) => void
  search: string
  onSearch: (s: string) => void
  selected: string | null
  onSelect: (sn: string) => void
  className?: string
  flat?: boolean
}) {
  return (
    <aside aria-label="Queue" className={cn("z-10 flex min-h-0 flex-col", flat ? "bg-background" : "glass rounded-2xl", className)}>
      <div className="flex flex-col gap-3 p-4 pb-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Queue</h2>
          <span className="font-mono text-xs text-muted-foreground">{bridges.length}</span>
        </div>
        <InputGroup className="bg-background/60">
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Bridge, town, route"
            aria-label="Filter bridges"
          />
        </InputGroup>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={filter}
          onValueChange={(v) => v && onFilter(v as QueueFilter)}
          aria-label="Filter"
          className="w-full"
        >
          <ToggleGroupItem value="all" className="flex-1">All</ToggleGroupItem>
          <ToggleGroupItem value="critical" className="flex-1">Critical</ToggleGroupItem>
          <ToggleGroupItem value="repeated" className="flex-1">Repeated</ToggleGroupItem>
          <ToggleGroupItem value="new" className="flex-1">Other</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        {bridges.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">No bridges match.</p>
        ) : (
          <ul role="listbox" aria-label="Bridges" className="flex flex-col gap-0.5 px-2 pb-2">
            {bridges.map((v, i) => {
              const b = v.bridge
              const rep = repeatedCount(v)
              return (
                <li key={b.structure_number} role="option" aria-selected={b.structure_number === selected}>
                  <Button
                    variant="ghost"
                    onClick={() => onSelect(b.structure_number)}
                    className={cn(
                      "h-auto w-full items-start justify-start gap-3 rounded-xl px-2.5 py-2 text-left font-normal",
                      b.structure_number === selected && "bg-foreground/[0.06]"
                    )}
                  >
                    <span className="w-5 pt-px font-mono text-xs text-muted-foreground">{i + 1}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[0.8125rem] font-semibold">{b.facility_carried}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        <span className="font-mono">{b.bdept}</span> · {b.town}
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <AttentionBadge attention={v.attention ?? "NONE"} />
                      {rep > 0 ? (
                        <span className="font-mono text-xs text-muted-foreground">{rep} repeated</span>
                      ) : null}
                    </span>
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </ScrollArea>
    </aside>
  )
}
