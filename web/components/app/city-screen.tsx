"use client"

import { ArrowLeftIcon, ScanIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { CityLayers, fitAll } from "@/components/app/city-map"
import { AttentionDot } from "@/components/app/ft-bits"
import { FtDetail } from "@/components/app/ft-detail"
import { FtDraftSheet } from "@/components/app/ft-draft-sheet"
import { FtQueue, matchesFilter, type QueueFilter } from "@/components/app/ft-queue"
import { ThemeToggle } from "@/components/theme-toggle"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Map, MapControls, useMap } from "@/components/ui/map"
import { Skeleton } from "@/components/ui/skeleton"
import type { Attention, BridgeView, Dataset, Draft } from "@/lib/contract"
import { approveDraft, loadDataset, useApprovals } from "@/lib/ft"

const LEGEND: { attention: Attention; label: string }[] = [
  { attention: "POSSIBLE_CRITICAL", label: "Critical?" },
  { attention: "NOT_DONE", label: "Worse / not done" },
  { attention: "NEW", label: "New" },
  { attention: "NONE", label: "Clear" },
]

function Camera({ view, bridges, onBack }: { view: BridgeView | undefined; bridges: BridgeView[]; onBack: () => void }) {
  const { map, isLoaded } = useMap()
  const lon = view?.bridge.lon
  const lat = view?.bridge.lat
  const wasFocused = useRef(false)
  useEffect(() => {
    if (!map || !isLoaded) return
    if (lon != null && lat != null) {
      wasFocused.current = true
      map.flyTo({ center: [lon, lat], zoom: 15.6, pitch: 62, bearing: -24, duration: 2200, essential: true })
    } else if (wasFocused.current) {
      wasFocused.current = false
      fitAll(map, bridges, 1600)
    }
  }, [map, isLoaded, lon, lat, bridges])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onBack])
  const reset = useCallback(() => {
    if (map) fitAll(map, bridges, 1400)
  }, [map, bridges])
  return (
    <Button variant="ghost" size="icon" aria-label="Show all bridges" onClick={reset} className="glass absolute top-3 right-3 z-10 rounded-xl">
      <ScanIcon aria-hidden="true" />
    </Button>
  )
}

export function CityScreen() {
  const { resolvedTheme } = useTheme()
  const [data, setData] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<QueueFilter>("all")
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const { log, save, approved } = useApprovals()

  useEffect(() => {
    loadDataset()
      .then(setData)
      .catch((e) => setError(String(e)))
  }, [])

  const bridges = useMemo(() => data?.bridges ?? [], [data])
  const list = useMemo(() => {
    const s = search.trim().toLowerCase()
    return bridges.filter(
      (v) =>
        matchesFilter(v, filter) &&
        (!s || `${v.bridge.bdept} ${v.bridge.facility_carried} ${v.bridge.feature_intersected} ${v.bridge.town}`.toLowerCase().includes(s))
    )
  }, [bridges, filter, search])
  const view = bridges.find((v) => v.bridge.structure_number === selected)
  const back = useCallback(() => setSelected(null), [])

  return (
    <div className="flex h-svh flex-col overflow-hidden md:grid md:grid-cols-2">
      <section className="order-2 flex min-h-0 flex-1 flex-col border-t md:order-1 md:border-t-0 md:border-r">
        <header className="flex h-14 shrink-0 items-center gap-2 px-3">
          {view ? (
            <Button variant="ghost" size="sm" onClick={back}>
              <ArrowLeftIcon aria-hidden="true" /> Queue
            </Button>
          ) : (
            <Link href="/" className="px-2 text-sm font-semibold tracking-tight">
              Follow-Through
            </Link>
          )}
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        {error ? (
          <Alert variant="destructive" className="m-3 w-auto">
            <AlertTitle>No dataset</AlertTitle>
            <AlertDescription>Run the pipeline build, then reload.</AlertDescription>
          </Alert>
        ) : !data ? (
          <div className="flex flex-col gap-2 p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : view ? (
          <FtDetail key={view.bridge.structure_number} view={view} approved={approved} onOpenDraft={setDraft} flat className="flex-1" />
        ) : (
          <FtQueue
            bridges={list}
            filter={filter}
            onFilter={setFilter}
            search={search}
            onSearch={setSearch}
            selected={selected}
            onSelect={setSelected}
            flat
            className="flex-1"
          />
        )}
      </section>

      <section className="relative order-1 h-[46svh] shrink-0 md:order-2 md:h-auto">
        <Map
          center={[-71.9, 42.3]}
          zoom={7.4}
          pitch={48}
          maxPitch={75}
          canvasContextAttributes={{ antialias: true }}
          theme={resolvedTheme === "dark" ? "dark" : "light"}
        >
          <CityLayers bridges={bridges} selected={selected} onSelect={setSelected} />
          <Camera view={view} bridges={bridges} onBack={back} />
          <MapControls position="bottom-right" showZoom showCompass />
        </Map>
        <ul aria-label="Legend" className="glass absolute bottom-3 left-3 z-10 hidden flex-col gap-1.5 rounded-xl px-3 py-2 md:flex">
          {LEGEND.map((l) => (
            <li key={l.attention} className="flex items-center gap-2 text-xs">
              <span className="flex w-4 justify-center">
                <AttentionDot attention={l.attention} />
              </span>
              {l.label}
            </li>
          ))}
        </ul>
      </section>

      <FtDraftSheet
        draft={draft}
        approved={draft ? approved.has(draft.draft_id) : false}
        onClose={() => setDraft(null)}
        onApprove={(d, body) => approveDraft(log, save, d, body, view?.bridge.bdept ?? d.structure_number)}
      />
    </div>
  )
}
