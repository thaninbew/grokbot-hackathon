"use client"

import { SearchIcon } from "lucide-react"

import { BridgeId, FlagBadge } from "@/components/app/flag"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { bin, scoreFor, type Bridge, type Flag, type Mode } from "@/lib/bridges"
import { cn } from "@/lib/utils"

export type Decision = "approved" | "rejected"

export function BridgeQueue({
  bridges,
  mode,
  filter,
  onFilter,
  search,
  onSearch,
  selectedId,
  onSelect,
  decisions,
  className,
}: {
  bridges: Bridge[]
  mode: Mode
  filter: Flag | "all"
  onFilter: (f: Flag | "all") => void
  search: string
  onSearch: (s: string) => void
  selectedId: string
  onSelect: (id: string) => void
  decisions: Record<string, Decision>
  className?: string
}) {
  return (
    <aside aria-label="Queue" className={cn("glass z-10 flex min-h-0 flex-col rounded-2xl", className)}>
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
            placeholder="Filter bridges"
            aria-label="Filter bridges"
          />
        </InputGroup>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={filter}
          onValueChange={(v) => v && onFilter(v as Flag | "all")}
          aria-label="Flag filter"
          className="w-full"
        >
          <ToggleGroupItem value="all" className="flex-1">All</ToggleGroupItem>
          <ToggleGroupItem value="critical" className="flex-1">Critical</ToggleGroupItem>
          <ToggleGroupItem value="watch" className="flex-1">Watch</ToggleGroupItem>
          <ToggleGroupItem value="cleared" className="flex-1">Cleared</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <ul role="listbox" aria-label="Bridges ranked by the agent" className="flex flex-col gap-0.5 px-2 pb-2">
          {bridges.map((b, i) => (
            <li key={b.id} role="option" aria-selected={b.id === selectedId}>
              <Button
                variant="ghost"
                onClick={() => onSelect(b.id)}
                className={cn(
                  "h-auto w-full items-start justify-start gap-3 rounded-xl px-2.5 py-2 text-left font-normal",
                  b.id === selectedId && "bg-foreground/[0.06]"
                )}
              >
                <span className="w-5 pt-px font-mono text-xs text-muted-foreground">{i + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[0.8125rem] font-semibold">{b.carries}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    <BridgeId id={bin(b.id)} className="text-xs" /> · {b.town}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  {decisions[b.id] === "approved" ? (
                    <Badge variant="secondary">Approved</Badge>
                  ) : decisions[b.id] === "rejected" ? (
                    <Badge variant="outline">Rejected</Badge>
                  ) : (
                    <FlagBadge flag={b.flag} />
                  )}
                  <span className="font-mono text-xs text-muted-foreground">{scoreFor(b, mode).toFixed(2)}</span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </ScrollArea>
    </aside>
  )
}
