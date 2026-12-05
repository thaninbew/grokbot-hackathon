"use client"

import { ArrowLeftIcon, DownloadIcon, HistoryIcon, ReceiptTextIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { toast } from "sonner"

import { AuditProvider } from "@/components/app/audit-trail"
import { AttentionDot } from "@/components/app/ft-bits"
import { Wordmark } from "@/components/app/ft-brand"
import { FtChat } from "@/components/app/ft-chat"
import { FtDetail } from "@/components/app/ft-detail"
import { FtDraftSheet } from "@/components/app/ft-draft-sheet"
import { FtQueue, matchesFilter, type QueueFilter } from "@/components/app/ft-queue"
import { AllSpans, BridgeSpan, CityLayers, loadSpans, PITCH, ViewControls, type BridgeSpans, type ViewMode } from "@/components/app/map-3d"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Map, MapControls, MapMarker, MarkerContent, MarkerTooltip, useMap } from "@/components/ui/map"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import type { BridgeView, Dataset, Draft } from "@/lib/contract"
import { townsOf, type AskQuery } from "@/lib/ask"
import { when } from "@/lib/audit"
import {
  decisionLabel,
  draftSources,
  findingIndex,
  latestDecisions,
  loadDataset,
  logToCsv,
  nameOf,
  plainOf,
  useApprovals,
  type LogEntry,
} from "@/lib/ft"
import { CURRENT_USER, initials, reviewerLabel } from "@/lib/reviewers"
import { cn } from "@/lib/utils"

const HOME: [number, number] = [-71.9, 42.38]
const QUEUE_W = 360
const RAIL_W = 232 // the queue stays visible as a narrow rail while a bridge page is open
const EASE = "ease-[cubic-bezier(0.22,1,0.36,1)]"

// Search: every typed word must appear somewhere; filler words are ignored, and common nicknames work
// ("pike bridge" finds the Mass Pike bridges, "b16061" finds B-16-061, "tobin" finds the Tobin Bridge).
const FILLER = new Set(["bridge", "bridges", "the", "over", "on", "in", "at", "of", "a"])
const NICKNAMES: [RegExp, string][] = [
  [/\bi-? ?90\b|turnpike/i, "mass pike masspike turnpike interstate 90 i90"],
  [/\bi-? ?93\b/i, "interstate 93 i93 expressway central artery"],
  [/\bstorrow\b/i, "storrow drive"],
  [/\bmbta|amtrak|railroad|red line|orange line\b/i, "train rail tracks t"],
  [/\briver|brook|creek|channel\b/i, "water stream"],
]

function searchWords(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((w) => w && !FILLER.has(w))
}

const hayCache = new WeakMap<BridgeView, string>()
function haystack(v: BridgeView): string {
  let h = hayCache.get(v)
  if (h) return h
  const b = v.bridge
  const p = plainOf(v)
  h = [nameOf(v), p?.official_name, ...(p?.search_terms ?? []), b.bdept, b.bdept.replaceAll("-", ""), b.facility_carried, b.feature_intersected, b.town].join(" ")
  for (const [re, extra] of NICKNAMES) if (re.test(h)) h += ` ${extra}`
  h = h.toLowerCase()
  hayCache.set(v, h)
  return h
}

function useViewport() {
  const [vp, setVp] = useState({ w: 1440, h: 900 })
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    on()
    window.addEventListener("resize", on)
    return () => window.removeEventListener("resize", on)
  }, [])
  return vp
}

/** Resizes the map once after a layout change and jumps to the target while the map is faded out;
 * picking another bridge with the layout unchanged flies there instead. */
function MapFollow({ view, layoutKey, mode, spanned }: { view: BridgeView | undefined; layoutKey: string; mode: ViewMode; spanned: boolean }) {
  const { map } = useMap()
  const lon = view?.bridge.lon
  const lat = view?.bridge.lat
  const prev = useRef(layoutKey)
  useEffect(() => {
    if (!map) return
    const changed = prev.current !== layoutKey
    prev.current = layoutKey
    const raf = requestAnimationFrame(() => {
      map.resize()
      const pitch = mode === "3d" ? (lon != null ? 55 : PITCH["3d"]) : 0
      const target =
        lon != null && lat != null
          ? { center: [lon, lat] as [number, number], zoom: spanned ? 17.5 : 15.5, pitch }
          : { center: HOME, zoom: 7.6, pitch, bearing: 0 }
      if (changed) map.jumpTo(target)
      else map.flyTo({ ...target, duration: 700 })
    })
    return () => cancelAnimationFrame(raf)
  }, [map, lon, lat, layoutKey, mode, spanned])
  return null
}

const LEGEND = [
  { a: "POSSIBLE_CRITICAL", label: "Urgent" },
  { a: "NOT_DONE", label: "Not fixed" },
  { a: "NEW", label: "To schedule" },
  { a: "NONE", label: "Minor only" },
] as const

export function FtScreen() {
  const { resolvedTheme } = useTheme()
  const vp = useViewport()
  const [data, setData] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<QueueFilter>("all")
  const [search, setSearch] = useState("")
  const [ask, setAsk] = useState<AskQuery | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [slot, setSlot] = useState<DOMRect | null>(null)
  const [closing, setClosing] = useState(false)
  const [mapShown, setMapShown] = useState(true)
  const [mapView, setMapView] = useState<ViewMode>("2d")
  const [spans, setSpans] = useState<BridgeSpans>({})
  const { log, save } = useApprovals()

  useEffect(() => {
    loadDataset()
      .then(setData)
      .catch((e) => setError(String(e)))
    loadSpans()
      .then(setSpans)
      .catch(() => setSpans({}))
  }, [])

  const all = useMemo(() => data?.bridges ?? [], [data])
  const list = useMemo(() => {
    const words = searchWords(search)
    return all.filter(
      (v) => matchesFilter(v, filter) && (!ask || ask.match(v)) && (!words.length || words.every((w) => haystack(v).includes(w)))
    )
  }, [all, filter, search, ask])
  const towns = useMemo(() => townsOf(all), [all])
  // Only decisions made in this browser; no seeded sample entries.
  const entries = useMemo(() => [...log].sort((a, b) => a.at.localeCompare(b.at)), [log])
  const decisions = useMemo(() => latestDecisions(entries), [entries])
  const view = all.find((v) => v.bridge.structure_number === selected)
  const open = !!view
  const visible = new Set(list.map((v) => v.bridge.structure_number))
  const desktop = vp.w >= 768
  const wide = vp.w >= 1280 // the bridge page has its right column (and the map card) from here up

  // Where the map card goes on the bridge page: over the #ft-map-slot placeholder. Measured once the page's
  // slide-in has finished (onAnimationEnd), with a timer as a fallback, and again on resize.
  const measure = useCallback(() => {
    const el = document.getElementById("ft-map-slot")
    setSlot(el ? el.getBoundingClientRect() : null)
  }, [])
  useEffect(() => {
    if (!open) return
    const t = setTimeout(measure, 420)
    window.addEventListener("resize", measure)
    return () => {
      clearTimeout(t)
      window.removeEventListener("resize", measure)
      setSlot(null)
    }
  }, [open, measure])

  let mapStyle: CSSProperties | undefined
  let mapMode: "full" | "card" | "hidden" | "inline" = "inline"
  if (desktop && !open) {
    mapMode = "full"
    mapStyle = { top: 0, left: QUEUE_W, width: vp.w - QUEUE_W, height: vp.h }
  } else if (desktop && open && wide && slot) {
    mapMode = "card"
    mapStyle = { top: slot.top, left: slot.left, width: slot.width, height: slot.height }
  } else if (open) {
    mapMode = "hidden"
  }
  const layoutKey = `${mapMode}-${Math.round(Number(mapStyle?.width ?? 0))}-${Math.round(Number(mapStyle?.top ?? 0))}`

  // The map never animates its size (that forces a redraw every frame and looked choppy). It fades out, moves
  // and resizes while invisible, then fades back in.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fade out on every layout change, then back in
    setMapShown(false)
    const t = setTimeout(() => setMapShown(true), 140)
    return () => clearTimeout(t)
  }, [layoutKey])

  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  function select(sn: string | null) {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    if (sn === null && open) {
      // let the page slide out before it unmounts
      setClosing(true)
      closeTimer.current = setTimeout(() => {
        setSelected(null)
        setClosing(false)
      }, 200)
      return
    }
    setClosing(false)
    setSelected(sn)
    document.getElementById("ft-detail-scroll")?.scrollTo({ top: 0 })
  }

  function goHome() {
    setFilter("all")
    setSearch("")
    setAsk(null)
    setDraft(null)
    select(null)
  }

  function decide(d: Draft, body: string, action: "APPROVED_NOT_SENT" | "REJECTED", reason?: string) {
    const entry: LogEntry = {
      at: new Date().toISOString(),
      draft_id: d.draft_id,
      bdept: view?.bridge.bdept ?? d.structure_number,
      title: d.title,
      action,
      body,
      written_by: d.created_by ?? "template",
      reviewer: CURRENT_USER.name,
      role: CURRENT_USER.role,
      edited: action === "APPROVED_NOT_SENT" && body.trim() !== (d.body_markdown ?? "").trim(),
      reason,
    }
    const next = [...log, entry]
    save(next)
    toast(`${action === "REJECTED" ? "Rejected" : "Approved"} by ${CURRENT_USER.name}`, {
      description: `${d.title} · ${decisionLabel(entry).toLowerCase()}`,
      action: {
        label: "Undo",
        onClick: () => save([...next, { ...entry, at: new Date().toISOString(), action: "UNDONE" }]),
      },
    })
  }

  function exportCsv() {
    const blob = new Blob([logToCsv(entries)], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = "hindsight-decisions.csv"
    a.click()
  }

  const headerButtons = (
    <>
      <Button asChild variant="ghost" size="sm" aria-label="AI Audit" title="AI Audit">
        <Link href="/audit">
          <ReceiptTextIcon aria-hidden="true" />
        </Link>
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setLogOpen(true)} aria-label="Decisions" title="Decisions">
        <HistoryIcon aria-hidden="true" />
        {decisions.size ? decisions.size : null}
      </Button>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Signed in as ${CURRENT_USER.name}`} title={CURRENT_USER.name} className="rounded-full">
            <Avatar size="sm">
              <AvatarFallback>{initials(CURRENT_USER.name)}</AvatarFallback>
            </Avatar>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64">
          <div className="flex items-center gap-3">
            <Avatar>
              <AvatarFallback>{initials(CURRENT_USER.name)}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">{CURRENT_USER.name}</span>
              <span className="text-xs text-muted-foreground">{CURRENT_USER.role}</span>
              <span className="text-xs text-muted-foreground">{CURRENT_USER.office}</span>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </>
  )

  return (
    <AuditProvider>
    <div className="flex h-svh flex-col md:flex-row">
      {/* queue */}
      <section
        aria-label="Bridges"
        style={desktop ? { width: open ? RAIL_W : QUEUE_W } : undefined}
        className="order-2 flex min-h-0 flex-1 flex-col border-r bg-background md:order-1 md:flex-none"
      >
        <header className="flex h-[49px] shrink-0 items-center gap-1 border-b px-4">
          <Link href="/bridges" aria-label="All bridges" onClick={goHome} className="flex min-w-0">
            <Wordmark />
          </Link>
          {open ? null : <div className="ml-auto flex shrink-0 items-center">{headerButtons}</div>}
        </header>
        {error ? (
          <Alert variant="destructive" className="m-4 w-auto">
            <AlertTitle>No data yet</AlertTitle>
            <AlertDescription>Run the pipeline build, then reload.</AlertDescription>
          </Alert>
        ) : !data ? (
          <div className="flex flex-col gap-3 p-4">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-16 w-full" />
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <div key={open ? "rail" : "full"} className={cn("flex min-h-0 flex-1 flex-col duration-300 animate-in fade-in motion-reduce:animate-none", EASE)}>
          <FtQueue
            all={all}
            bridges={list}
            summary={data.summary}
            filter={filter}
            onFilter={setFilter}
            search={search}
            onSearch={setSearch}
            selected={selected}
            onSelect={select}
            compact={open && desktop}
            askSlot={
              ask ? (
                <div className="flex items-center gap-2 rounded-lg bg-foreground/[0.05] px-2.5 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    From chat: <span className="font-mono text-foreground">{ask.sql}</span>
                  </span>
                  <Button variant="ghost" size="sm" className="h-auto px-1.5 py-0.5 text-xs" onClick={() => setAsk(null)}>
                    Clear
                  </Button>
                </div>
              ) : null
            }
          />
          </div>
        )}
      </section>

      {/* map: fills the right side; on a bridge page it shrinks into the card at the top right */}
      <div
        style={mapStyle}
        className={cn(
          "order-1 overflow-hidden md:order-2",
          mapMode === "inline" && "relative h-52 shrink-0",
          mapMode === "full" && "fixed z-10",
          mapMode === "card" && "fixed z-30 rounded-2xl border shadow-float",
          mapMode === "hidden" && "pointer-events-none fixed inset-0 z-0",
          (mapMode === "full" || mapMode === "card") && "transition-opacity duration-300 motion-reduce:transition-none",
          (mapMode === "hidden" || !mapShown || closing) && "pointer-events-none opacity-0",
          EASE
        )}
      >
        <Map center={HOME} zoom={7.6} maxPitch={75} theme={resolvedTheme === "dark" ? "dark" : "light"}>
          {mapView === "3d" ? (
            <CityLayers
              bridges={all}
              spans={spans}
              mode={mapView}
              selected={selected}
              onSelect={select}
              dimmed={(v) => !open && !visible.has(v.bridge.structure_number)}
              label={(v) => `${nameOf(v)}\n${plainOf(v)?.headline ?? ""}`}
            />
          ) : null}
          {mapView === "2d" && all.map((v) =>
            v.bridge.lon != null && v.bridge.lat != null ? (
              <MapMarker key={v.bridge.structure_number} longitude={v.bridge.lon} latitude={v.bridge.lat} onClick={() => select(v.bridge.structure_number)}>
                <MarkerContent className={visible.has(v.bridge.structure_number) || open ? "" : "opacity-25"}>
                  <AttentionDot attention={v.attention ?? "NONE"} selected={v.bridge.structure_number === selected} />
                </MarkerContent>
                <MarkerTooltip>
                  <span className="font-medium">{nameOf(v)}</span>
                  <br />
                  <span className="text-muted-foreground">{plainOf(v)?.headline}</span>
                </MarkerTooltip>
              </MapMarker>
            ) : null
          )}
          <AllSpans bridges={all} spans={spans} />
          <BridgeSpan lines={selected ? spans[selected]?.lines : undefined} attention={view ? (view.attention ?? "NONE") : null} />
          <MapFollow view={view} layoutKey={layoutKey} mode={mapView} spanned={!!(selected && spans[selected])} />
          {mapMode === "card" ? null : <MapControls position="top-right" showZoom />}
          {mapMode === "full" ? <ViewControls mode={mapView} onMode={setMapView} bridges={all} /> : null}
        </Map>
        {mapMode === "full" ? (
          <div className="glass absolute top-3 right-14 z-10 hidden items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium lg:flex">
            {LEGEND.map((l) => (
              <span key={l.a} className="flex items-center gap-1.5">
                <AttentionDot attention={l.a} />
                {l.label}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* bridge page: fills everything right of the queue rail (full screen on phones) */}
      {open && view ? (
        <div
          style={desktop ? { left: RAIL_W } : undefined}
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && !closing) measure()
          }}
          className={cn(
            "fixed inset-y-0 right-0 left-0 z-20 flex flex-col bg-background shadow-float motion-reduce:animate-none",
            EASE,
            closing
              ? "fill-mode-forwards duration-200 animate-out fade-out slide-out-to-right-6"
              : "duration-[380ms] animate-in fade-in slide-in-from-right-10"
          )}
        >
          <header className="flex h-[49px] shrink-0 items-center gap-2 border-b px-3 md:px-6">
            <Button variant="ghost" size="sm" onClick={() => select(null)}>
              <ArrowLeftIcon aria-hidden="true" /> All bridges
            </Button>
            <span className="mx-1 hidden h-5 w-px bg-border sm:block md:hidden" />
            <Link href="/bridges" aria-label="All bridges" onClick={goHome} className="hidden sm:flex md:hidden">
              <Wordmark />
            </Link>
            <div className="ml-auto flex shrink-0 items-center">{headerButtons}</div>
          </header>
          <div id="ft-detail-scroll" className="min-h-0 flex-1 overflow-y-auto">
            <FtDetail key={view.bridge.structure_number} view={view} decisions={decisions} onOpenDraft={setDraft} />
          </div>
        </div>
      ) : null}

      <div className="fixed right-4 bottom-4 z-50">
        <FtChat bridges={all} selected={view} onSelect={select} open={chatOpen} onOpenChange={setChatOpen} towns={towns} filter={ask} onFilter={setAsk} />
      </div>

      <FtDraftSheet
        draft={draft}
        decision={draft ? decisions.get(draft.draft_id) ?? null : null}
        sources={draft && view ? draftSources(draft, findingIndex(view)) : []}
        onClose={() => setDraft(null)}
        onApprove={(d, body) => decide(d, body, "APPROVED_NOT_SENT")}
        onReject={(d, body, reason) => decide(d, body, "REJECTED", reason)}
      />

      <Sheet open={logOpen} onOpenChange={setLogOpen}>
        <SheetContent className="flex flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Decisions</SheetTitle>
            <SheetDescription>Who approved or rejected what, and when. Saved in this browser. Nothing is sent.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4">
            {entries.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No decisions yet.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {[...entries].reverse().map((e, i) => (
                  <li key={i} className="flex gap-3 py-2.5">
                    <Avatar size="sm" className="mt-0.5">
                      <AvatarFallback>{initials(e.reviewer ?? "?")}</AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 truncate text-body font-medium">{e.title}</span>
                        {e.sample ? <Badge variant="outline" className="shrink-0">Sample</Badge> : null}
                      </div>
                      <span className="text-xs">
                        <span className={e.action === "REJECTED" ? "text-critical-fg" : e.action === "UNDONE" ? "text-muted-foreground" : "text-success-fg"}>
                          {decisionLabel(e)}
                        </span>{" "}
                        <span className="text-muted-foreground">by {reviewerLabel(e)}</span>
                      </span>
                      {e.reason ? <span className="text-xs text-muted-foreground">“{e.reason}”</span> : null}
                      <span className="font-mono text-xs text-muted-foreground">
                        {e.bdept} · {when(e.at)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="p-4">
            <Button className="w-full" disabled={entries.length === 0} onClick={exportCsv}>
              <DownloadIcon aria-hidden="true" /> Export CSV
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
    </AuditProvider>
  )
}
