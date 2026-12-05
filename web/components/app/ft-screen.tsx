"use client"

import { ArrowLeftIcon, DownloadIcon, HistoryIcon, UserRoundCheckIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { toast } from "sonner"

import { ApproverDialog } from "@/components/app/ft-approver"
import { AttentionDot } from "@/components/app/ft-bits"
import { Wordmark } from "@/components/app/ft-brand"
import { FtChat } from "@/components/app/ft-chat"
import { FtDetail } from "@/components/app/ft-detail"
import { FtDraftSheet } from "@/components/app/ft-draft-sheet"
import { FtQueue, matchesFilter, type QueueFilter } from "@/components/app/ft-queue"
import { ThemeToggle } from "@/components/theme-toggle"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Map, MapControls, MapMarker, MarkerContent, MarkerTooltip, useMap } from "@/components/ui/map"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import type { BridgeView, Dataset, Draft } from "@/lib/contract"
import {
  draftSources,
  findingIndex,
  loadDataset,
  logToCsv,
  nameOf,
  plainOf,
  useApprovals,
  useApprover,
  whenText,
  type Approver,
  type LogEntry,
} from "@/lib/ft"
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
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [askWho, setAskWho] = useState(false)
  const pending = useRef<{ d: Draft; body: string } | null>(null)
  const [slot, setSlot] = useState<DOMRect | null>(null)
  const { log, save, approved, approvals } = useApprovals()
  const { approver, saveApprover } = useApprover()

  useEffect(() => {
    loadDataset()
      .then(setData)
      .catch((e) => setError(String(e)))
  }, [])

  const all = useMemo(() => data?.bridges ?? [], [data])
  const list = useMemo(() => {
    const words = searchWords(search)
    return all.filter((v) => matchesFilter(v, filter) && (!words.length || words.every((w) => haystack(v).includes(w))))
  }, [all, filter, search])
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

  function record(d: Draft, body: string, who: Approver) {
    const entry: LogEntry = {
      at: new Date().toISOString(),
      draft_id: d.draft_id,
      bdept: view?.bridge.bdept ?? d.structure_number,
      title: d.title,
      action: "APPROVED_NOT_SENT",
      body,
      written_by: d.created_by ?? "template",
      approved_by: who.name,
      approver_role: who.role,
    }
    const next = [...log, entry]
    save(next)
    toast(`Approved by ${who.name}`, {
      description: `${d.title} · not sent`,
      action: {
        label: "Undo",
        onClick: () => save([...next, { ...entry, at: new Date().toISOString(), action: "UNDONE" }]),
      },
    })
  }

  function approve(d: Draft, body: string) {
    if (!approver) {
      pending.current = { d, body }
      setAskWho(true)
      return
    }
    record(d, body, approver)
  }

  function exportCsv() {
    const blob = new Blob([logToCsv(log)], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = "hindsight-approvals.csv"
    a.click()
  }

  const approvalsButton = (
    <Button variant="ghost" size="sm" onClick={() => setLogOpen(true)}>
      <HistoryIcon aria-hidden="true" /> Approvals{approved.size ? ` (${approved.size})` : ""}
    </Button>
  )
  const whoButton = (
    <Button variant="ghost" size="sm" onClick={() => setAskWho(true)} title="Who is approving">
      <UserRoundCheckIcon aria-hidden="true" />
      <span className="max-w-40 truncate">{approver ? approver.name : "Sign in to approve"}</span>
    </Button>
  )

  return (
    <div className="flex h-svh flex-col md:flex-row">
      {/* queue */}
      <section aria-label="Bridges" className="order-2 flex min-h-0 flex-1 flex-col border-r bg-background md:order-1 md:w-[360px] md:flex-none">
        <header className="flex items-center gap-1 border-b px-4 py-2.5">
          <Link href="/" aria-label="Hindsight home" className="flex min-w-0">
            <Wordmark />
          </Link>
          <div className="ml-auto flex items-center">
            <Button variant="ghost" size="icon-sm" onClick={() => setLogOpen(true)} aria-label="Approvals" title="Approvals">
              <HistoryIcon aria-hidden="true" />
            </Button>
            <ThemeToggle />
          </div>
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
            <div className="ml-auto flex items-center gap-0.5">
              <span className="hidden md:flex">{whoButton}</span>
              <span className="hidden sm:flex">{approvalsButton}</span>
              <ThemeToggle />
            </div>
          </header>
          <div id="ft-detail-scroll" className="min-h-0 flex-1 overflow-y-auto">
            <FtDetail key={view.bridge.structure_number} view={view} approved={approved} approvals={approvals} onOpenDraft={setDraft} />
          </div>
        </div>
      ) : null}

      <div className="fixed right-4 bottom-4 z-50">
        <FtChat bridges={all} selected={view} onSelect={select} open={chatOpen} onOpenChange={setChatOpen} />
      </div>

      <FtDraftSheet
        draft={draft}
        approved={draft ? approved.has(draft.draft_id) : false}
        approval={draft ? approvals[draft.draft_id] : undefined}
        approver={approver}
        sources={draft && view ? draftSources(draft, findingIndex(view)) : []}
        onClose={() => setDraft(null)}
        onApprove={approve}
      />

      <ApproverDialog
        open={askWho}
        initial={approver}
        onOpenChange={(o) => {
          setAskWho(o)
          if (!o) pending.current = null
        }}
        onSave={(a) => {
          saveApprover(a)
          setAskWho(false)
          const p = pending.current
          pending.current = null
          if (p) record(p.d, p.body, a)
          else toast(`Signed in as ${a.name}`, { description: a.role })
        }}
      />

      <Sheet open={logOpen} onOpenChange={setLogOpen}>
        <SheetContent className="flex flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Approvals</SheetTitle>
            <SheetDescription>Who signed off on what, and when. Saved in this browser. Nothing is sent.</SheetDescription>
          </SheetHeader>
          <div className="px-4">{whoButton}</div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4">
            {log.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No approvals yet.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {[...log].reverse().map((e, i) => (
                  <li key={i} className="flex flex-col gap-0.5 py-2.5">
                    <span className="text-[0.8125rem] font-medium">{e.title}</span>
                    <span className="text-xs">
                      {e.action === "UNDONE" ? "Approval undone" : "Approved, not sent"}
                      {e.approved_by ? (
                        <>
                          {" "}by <span className="font-medium">{e.approved_by}</span>
                          {e.approver_role ? <span className="text-muted-foreground">, {e.approver_role}</span> : null}
                        </>
                      ) : null}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {e.bdept} · {whenText(e.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="p-4">
            <Button className="w-full" disabled={log.length === 0} onClick={exportCsv}>
              <DownloadIcon aria-hidden="true" /> Export CSV
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
