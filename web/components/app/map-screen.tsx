"use client"

import { CloudRainWindIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"
import { useMemo, useState } from "react"
import { toast } from "sonner"

import { BridgeDetail } from "@/components/app/bridge-detail"
import { BridgeQueue, type Decision } from "@/components/app/bridge-queue"
import { FLAGS, FlagDot } from "@/components/app/flag"
import { QUERIES, QueryBar, type Query } from "@/components/app/query-bar"
import { Badge } from "@/components/ui/badge"
import { Map, MapControls, MapMarker, MarkerContent } from "@/components/ui/map"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ALL_BRIDGES, ranked, scoreFor, type Flag, type Mode } from "@/lib/bridges"

export function MapScreen() {
  const { resolvedTheme } = useTheme()
  const [mode, setMode] = useState<Mode>("normal")
  const [filter, setFilter] = useState<Flag | "all">("all")
  const [search, setSearch] = useState("")
  const [query, setQuery] = useState<Query>(QUERIES[0])
  const [decisions, setDecisions] = useState<Record<string, Decision>>({})
  const list = useMemo(() => {
    const s = search.trim().toLowerCase()
    return ranked(mode, filter).filter(
      (b) => query.match(b) && (!s || `${b.carries} ${b.over} ${b.town} ${b.id}`.toLowerCase().includes(s))
    )
  }, [mode, filter, search, query])
  const [selectedId, setSelectedId] = useState(list[0]?.id ?? ALL_BRIDGES[0].id)
  const selected = ALL_BRIDGES.find((b) => b.id === selectedId) ?? ALL_BRIDGES[0]
  const visible = new Set(list.map((b) => b.id))

  function decide(d: Decision) {
    const id = selected.id
    const before = decisions[id]
    setDecisions((m) => ({ ...m, [id]: d }))
    toast(d === "approved" ? "Flag approved" : "Flag rejected", {
      description: selected.carries,
      action: {
        label: "Undo",
        onClick: () =>
          setDecisions((m) => {
            const next = { ...m }
            if (before) next[id] = before
            else delete next[id]
            return next
          }),
      },
    })
  }

  return (
    <div className="relative isolate flex flex-col gap-3 md:block md:h-[680px] md:overflow-hidden md:rounded-2xl md:border">
      <div className="relative h-80 overflow-hidden rounded-2xl border md:absolute md:inset-0 md:h-auto md:rounded-none md:border-0">
        <Map center={[-71.075, 42.355]} zoom={12.2} theme={resolvedTheme === "dark" ? "dark" : "light"}>
          {ALL_BRIDGES.map((b) => (
            <MapMarker key={b.id} longitude={b.lon} latitude={b.lat} onClick={() => setSelectedId(b.id)}>
              <MarkerContent className={visible.has(b.id) ? "" : "opacity-25"}>
                <FlagDot flag={b.flag} selected={b.id === selectedId} large={scoreFor(b, mode) >= 0.6} />
              </MarkerContent>
            </MapMarker>
          ))}
          <MapControls position="bottom-right" showZoom showLocate className="bottom-3 md:right-[25.5rem]" />
        </Map>
      </div>

      <BridgeQueue
        bridges={list}
        mode={mode}
        filter={filter}
        onFilter={setFilter}
        search={search}
        onSearch={setSearch}
        selectedId={selectedId}
        onSelect={setSelectedId}
        decisions={decisions}
        className="h-96 md:absolute md:top-3 md:bottom-3 md:left-3 md:h-auto md:w-[340px]"
      />

      <QueryBar
        query={query}
        onQuery={setQuery}
        className="md:hidden lg:absolute lg:top-3 lg:left-[364px] lg:flex lg:w-[min(420px,calc(100%-776px))] lg:min-w-56"
      />

      <ToggleGroup
        type="single"
        size="sm"
        value={mode}
        onValueChange={(v) => v && setMode(v as Mode)}
        aria-label="Mode"
        className="glass absolute top-3 right-3 z-10 rounded-xl p-1 max-md:top-3 max-md:right-3"
      >
        <ToggleGroupItem value="normal" className="gap-1.5 rounded-lg px-2.5">
          <SunIcon aria-hidden="true" />
          Normal
        </ToggleGroupItem>
        <ToggleGroupItem
          value="storm"
          className="gap-1.5 rounded-lg px-2.5 data-[state=on]:bg-signal data-[state=on]:text-primary-foreground"
        >
          <CloudRainWindIcon aria-hidden="true" />
          Storm
        </ToggleGroupItem>
      </ToggleGroup>

      <BridgeDetail
        bridge={selected}
        mode={mode}
        decision={decisions[selected.id]}
        onDecide={decide}
        className="md:absolute md:top-16 md:right-3 md:bottom-3 md:w-[380px]"
      />

      <div className="glass absolute bottom-3 left-[364px] z-10 hidden items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium lg:flex">
        {(Object.keys(FLAGS) as Flag[]).map((f) => (
          <span key={f} className="flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${FLAGS[f].dot}`} />
            {FLAGS[f].label}
          </span>
        ))}
        <Badge variant="outline" className="ml-1">NBI sample</Badge>
      </div>
    </div>
  )
}
