"use client"

import { ArrowLeftIcon, RotateCcwIcon, RotateCwIcon } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { CityLayers, fitAll, PITCH, type ViewMode } from "@/components/app/city-map"
import { AttentionDot } from "@/components/app/ft-bits"
import { FtDetail } from "@/components/app/ft-detail"
import { FtDraftSheet } from "@/components/app/ft-draft-sheet"
import { FtQueue, matchesFilter, type QueueFilter } from "@/components/app/ft-queue"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Map, MapControls, useMap } from "@/components/ui/map"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Attention, BridgeView, Dataset, Draft } from "@/lib/contract"
import { approveDraft, loadDataset, loadSpans, useApprovals, type BridgeSpans } from "@/lib/ft"

const LEGEND: { attention: Attention; label: string }[] = [
  { attention: "POSSIBLE_CRITICAL", label: "Critical?" },
  { attention: "NOT_DONE", label: "Worse / not done" },
  { attention: "NEW", label: "New" },
  { attention: "NONE", label: "Clear" },
]

function Camera({ view, bridges, mode, onBack }: { view: BridgeView | undefined; bridges: BridgeView[]; mode: ViewMode; onBack: () => void }) {
  const { map, isLoaded } = useMap()
  const lon = view?.bridge.lon
  const lat = view?.bridge.lat
  const wasFocused = useRef(false)
  useEffect(() => {
    if (!map || !isLoaded) return
    map.setMaxPitch(mode === "3d" ? 75 : 0)
    if (lon != null && lat != null) {
      wasFocused.current = true
      map.flyTo({ center: [lon, lat], zoom: 18.7, pitch: mode === "3d" ? 55 : 0, bearing: mode === "3d" ? -24 : 0, duration: 2200, essential: true })
    } else if (wasFocused.current) {
      wasFocused.current = false
      fitAll(map, bridges, 1600, mode)
    } else {
      map.easeTo({ pitch: PITCH[mode], duration: 700 })
    }
  }, [map, isLoaded, lon, lat, bridges, mode])
  useEffect(() => {
    if (!map) return
    map.scrollZoom.setZoomRate(1 / 55)
    map.scrollZoom.setWheelZoomRate(1 / 250)
  }, [map])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onBack])
  return null
}

function ViewControls({ mode, onMode }: { mode: ViewMode; onMode: (m: ViewMode) => void }) {
  const { map } = useMap()
  const rotate = (deg: number) => map?.easeTo({ bearing: map.getBearing() + deg, duration: 500 })
  return (
    <div className="glass absolute top-3 right-3 z-10 flex items-center gap-1 rounded-xl p-1">
      <ToggleGroup type="single" size="sm" value={mode} onValueChange={(v) => v && onMode(v as ViewMode)} aria-label="View">
        <ToggleGroupItem value="2d" className="px-2.5 font-mono text-xs">2D</ToggleGroupItem>
        <ToggleGroupItem value="3d" className="px-2.5 font-mono text-xs">3D</ToggleGroupItem>
      </ToggleGroup>
      {[
        { deg: -45, label: "Rotate left", Icon: RotateCcwIcon },
        { deg: 45, label: "Rotate right", Icon: RotateCwIcon },
      ].map(({ deg, label, Icon }) => (
        <Tooltip key={label}>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={label} onClick={() => rotate(deg)}>
              <Icon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}

export function CityScreen() {
  const [data, setData] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<QueueFilter>("all")
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [mode, setMode] = useState<ViewMode>("3d")
  const [spans, setSpans] = useState<BridgeSpans>({})
  const { log, save, approved } = useApprovals()

  useEffect(() => {
    loadDataset()
      .then(setData)
      .catch((e) => setError(String(e)))
    loadSpans()
      .then(setSpans)
      .catch(() => setSpans({}))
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
          pitch={PITCH["3d"]}
          maxPitch={75}
          canvasContextAttributes={{ antialias: true }}
          theme="light"
        >
          <CityLayers bridges={bridges} spans={spans} mode={mode} selected={selected} onSelect={setSelected} />
          <Camera view={view} bridges={bridges} mode={mode} onBack={back} />
          <ViewControls mode={mode} onMode={setMode} />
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
