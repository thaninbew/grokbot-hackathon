"use client"

import { CodeXmlIcon, SparklesIcon } from "lucide-react"
import { useEffect, useState } from "react"

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import type { Bridge } from "@/lib/bridges"
import { cn } from "@/lib/utils"

export type Query = { ask: string; sql: string; match: (b: Bridge) => boolean }

export const QUERIES: readonly Query[] = [
  { ask: "All bridges in Boston, Cambridge, Somerville", sql: "town IN (boston, cambridge, somerville)", match: () => true },
  { ask: "Critical bridges over water", sql: "lowest <= 4 AND crosses = water", match: (b) => b.lowest <= 4 && b.overWater },
  { ask: "Busy bridges in poor condition", sql: "lowest <= 4 AND adt > 30000", match: (b) => b.lowest <= 4 && b.adt > 30000 },
  { ask: "Built before 1960", sql: "year_built < 1960", match: (b) => b.built < 1960 },
]

export function QueryBar({ query, onQuery, className }: { query: Query; onQuery: (q: Query) => void; className?: string }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return (
    <div className={cn("glass z-10 flex flex-col gap-1 rounded-xl p-1.5", className)}>
      <Button variant="ghost" onClick={() => setOpen(true)} className="h-9 justify-start gap-2 px-2.5 font-normal">
        <SparklesIcon className="text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{query.ask}</span>
        <Kbd className="ml-auto">⌘K</Kbd>
      </Button>
      <p className="flex items-center gap-1.5 truncate px-2.5 pb-1 font-mono text-[0.6875rem] text-muted-foreground">
        <CodeXmlIcon className="size-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{query.sql}</span>
      </p>
      <CommandDialog open={open} onOpenChange={setOpen} title="Ask the map" description="Ask about bridges in plain English">
        <Command>
        <CommandInput placeholder="Ask about bridges" />
        <CommandList>
          <CommandEmpty>No match.</CommandEmpty>
          <CommandGroup heading="Suggestions">
            {QUERIES.map((q) => (
              <CommandItem
                key={q.ask}
                onSelect={() => {
                  onQuery(q)
                  setOpen(false)
                }}
              >
                <SparklesIcon aria-hidden="true" />
                {q.ask}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
        </Command>
      </CommandDialog>
    </div>
  )
}
