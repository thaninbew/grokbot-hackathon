"use client"

import { ArrowLeftIcon, DownloadIcon, HistoryIcon, ReceiptTextIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react"
import { toast } from "sonner"

import { AuditProvider } from "@/components/app/audit-trail"
import { AttentionDot } from "@/components/app/ft-bits"
import { Wordmark } from "@/components/app/ft-brand"
import { FtChat } from "@/components/app/ft-chat"
import { FtDetail } from "@/components/app/ft-detail"
import { FtDraftSheet } from "@/components/app/ft-draft-sheet"
import { FtQueue, matchesFilter, type QueueFilter } from "@/components/app/ft-queue"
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
import { CURRENT_USER, initials, reviewerLabel, sampleLog } from "@/lib/reviewers"
import { cn } from "@/lib/utils"

const HOME: [number, number] = [-71.9, 42.38]
const QUEUE_W = 360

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

/** Keeps MapLibre's canvas in step while the map container animates, then centres the selected bridge. */
function MapFollow({ view, layoutKey }: { view: BridgeView | undefined; layoutKey: string }) {
  const { map } = useMap()
  const lon = view?.bridge.lon
  const lat = view?.bridge.lat
  useEffect(() => {
    if (!map) return
    let raf = 0
    const start = performance.now()
    const tick = () => {
      map.resize()
      if (performance.now() - start < 420) raf = requestAnimationFrame(tick)
      else if (lon != null && lat != null) map.flyTo({ center: [lon, lat], zoom: 15.5, duration: 700 })
      else map.flyTo({ center: HOME, zoom: 7.6, duration: 700 })
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [map, lon, lat, layoutKey])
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
  const { log, save } = useApprovals()

  useEffect(() => {
    loadDataset()
      .then(setData)
      .catch((e) => setError(String(e)))
  }, [])

  const all = useMemo(() => data?.bridges ?? [], [data])
  const list = useMemo(() => {
    const words = searchWords(search)
    return all.filter(
      (v) => matchesFilter(v, filter) && (!ask || ask.match(v)) && (!words.length || words.every((w) => haystack(v).includes(w)))
    )
  }, [all, filter, search, ask])
  const towns = useMemo(() => townsOf(all), [all])
  const entries = useMemo(() => [...(data ? sampleLog(data) : []), ...log].sort((a, b) => a.at.localeCompare(b.at)), [data, log])
  const decisions = useMemo(() => latestDecisions(entries), [entries])
  const view = all.find((v) => v.bridge.structure_number === selected)
  const open = !!view
  const visible = new Set(list.map((v) => v.bridge.structure_number))
  const desktop = vp.w >= 768
  const wide = vp.w >= 1024

  // Where the map card goes on the bridge page: over the #ft-map-slot placeholder.
  const measure = useCallback(() => {
    const el = document.getElementById("ft-map-slot")
    setSlot(el ? el.getBoundingClientRect() : null)
  }, [])
  useEffect(() => {
    if (!open) return
    const t = setTimeout(measure, 30)
    const t2 = setTimeout(measure, 260) // after the page's slide-in animation settles
    window.addEventListener("resize", measure)
    return () => {
      clearTimeout(t)
      clearTimeout(t2)
      window.removeEventListener("resize", measure)
    }
  }, [open, measure, selected])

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

  function select(sn: string | null) {
    setSelected(sn)
    document.getElementById("ft-detail-scroll")?.scrollTo({ top: 0 })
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
      <section aria-label="Bridges" className="order-2 flex min-h-0 flex-1 flex-col border-r bg-background md:order-1 md:w-[360px] md:flex-none">
        <header className="flex items-center gap-1 border-b px-4 py-2.5">
          <Link href="/" aria-label="Hindsight home" className="flex min-w-0">
            <Wordmark />
          </Link>
          <div className="ml-auto flex shrink-0 items-center">{headerButtons}</div>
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
            compact={false}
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
        )}
      </section>

      {/* map: fills the right side; on a bridge page it shrinks into the card at the top right */}
      <div
        style={mapStyle}
        className={cn(
          "order-1 overflow-hidden md:order-2",
          mapMode === "inline" && "relative h-52 shrink-0",
          mapMode === "full" && "fixed z-10 transition-[top,left,width,height,border-radius] duration-300 ease-[var(--ease-standard)]",
          mapMode === "card" && "fixed z-30 rounded-2xl border shadow-xl transition-[top,left,width,height,border-radius] duration-300 ease-[var(--ease-standard)]",
          mapMode === "hidden" && "pointer-events-none fixed inset-0 z-0 opacity-0"
        )}
      >
        <Map center={HOME} zoom={7.6} theme={resolvedTheme === "dark" ? "dark" : "light"}>
          {all.map((v) =>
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
          <MapFollow view={view} layoutKey={`${mapMode}-${mapStyle?.width ?? 0}`} />
          {mapMode === "card" ? null : <MapControls position="top-right" showZoom />}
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

      {/* bridge page: full screen */}
      {open && view ? (
        <div className="fixed inset-0 z-20 flex flex-col bg-background duration-200 animate-in fade-in">
          <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2 md:px-6">
            <Button variant="ghost" size="sm" onClick={() => select(null)}>
              <ArrowLeftIcon aria-hidden="true" /> All bridges
            </Button>
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
            <Link href="/" aria-label="Hindsight home" className="hidden sm:flex">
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
                        <span className="min-w-0 truncate text-[0.8125rem] font-medium">{e.title}</span>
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
