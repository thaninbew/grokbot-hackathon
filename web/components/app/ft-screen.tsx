"use client"

import { DownloadIcon, HistoryIcon, ReceiptTextIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { AuditProvider } from "@/components/app/audit-trail"
import { Wordmark } from "@/components/app/ft-brand"
import { AttentionDot } from "@/components/app/ft-bits"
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
import { draftSources, findingIndex, loadDataset, logToCsv, nameOf, plainOf, useApprovals, type LogEntry } from "@/lib/ft"
import { cn } from "@/lib/utils"

const HOME: [number, number] = [-71.9, 42.38]

// Search: every typed word must appear somewhere; filler words are ignored, and common nicknames work
// ("pike bridge" finds the I-90 bridges, "b16061" finds B-16-061).
const FILLER = new Set(["bridge", "bridges", "the", "over", "on", "in", "at", "of", "a"])
const NICKNAMES: [RegExp, string][] = [
  [/\bi-? ?90\b/i, "mass pike masspike turnpike interstate 90 i90"],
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
  h = `${nameOf(v)} ${b.bdept} ${b.bdept.replaceAll("-", "")} ${b.facility_carried} ${b.feature_intersected} ${b.town}`
  for (const [re, extra] of NICKNAMES) if (re.test(h)) h += ` ${extra}`
  h = h.toLowerCase()
  hayCache.set(v, h)
  return h
}
const DETAIL_W = 460 // px, keep in sync with md:w-[460px] below

function FlyTo({ view }: { view: BridgeView | undefined }) {
  const { map } = useMap()
  const lon = view?.bridge.lon
  const lat = view?.bridge.lat
  useEffect(() => {
    if (!map) return
    const wide = window.matchMedia("(min-width: 768px)").matches
    if (lon != null && lat != null)
      map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 13), duration: 800, padding: { left: wide ? DETAIL_W : 0, top: 0, right: 0, bottom: 0 } })
    else map.flyTo({ center: HOME, zoom: 7.6, duration: 800, padding: { left: 0, top: 0, right: 0, bottom: 0 } })
  }, [map, lon, lat])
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
  const [data, setData] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<QueueFilter>("all")
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const { log, save, approved } = useApprovals()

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

  function select(sn: string | null) {
    setSelected(sn)
    document.getElementById("ft-detail-scroll")?.scrollTo({ top: 0 })
  }

  function approve(d: Draft, body: string) {
    const entry: LogEntry = {
      at: new Date().toISOString(),
      draft_id: d.draft_id,
      bdept: view?.bridge.bdept ?? d.structure_number,
      title: d.title,
      action: "APPROVED_NOT_SENT",
      body,
      written_by: d.created_by ?? "template",
    }
    const next = [...log, entry]
    save(next)
    toast("Approved, not sent", {
      description: d.title,
      action: {
        label: "Undo",
        onClick: () => save([...next, { ...entry, at: new Date().toISOString(), action: "UNDONE" }]),
      },
    })
  }

  function exportCsv() {
    const blob = new Blob([logToCsv(log)], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = "hindsight-approvals.csv"
    a.click()
  }

  return (
    <AuditProvider>
    <div className="flex h-svh flex-col md:flex-row">
      {/* left: queue, shrinks to a rail when a bridge is open */}
      <section
        aria-label="Bridges"
        className={cn(
          "order-2 flex min-h-0 flex-1 flex-col border-r bg-background transition-[width] duration-200 ease-[var(--ease-standard)] md:order-1 md:flex-none",
          open ? "md:w-[200px]" : "md:w-[360px]"
        )}
      >
        <header className={cn("flex items-center gap-1 border-b py-2.5", open ? "px-2.5" : "px-4")}>
          <Link href="/" aria-label="Hindsight home" className="flex min-w-0">
            <Wordmark compact={open} />
          </Link>
          <div className="ml-auto flex items-center">
            <Button asChild variant="ghost" size="sm" aria-label="AI Audit" title="AI Audit">
              <Link href="/audit">
                <ReceiptTextIcon aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setLogOpen(true)} aria-label="Approvals" title="Approvals">
              <HistoryIcon aria-hidden="true" />
              {approved.size ? approved.size : null}
            </Button>
            {open ? null : <ThemeToggle />}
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
            compact={open}
          />
        )}
      </section>

      {/* right: map, with the detail panel sliding out over its left edge */}
      <div className="relative order-1 h-52 shrink-0 overflow-hidden md:order-2 md:h-auto md:flex-1">
        <Map center={HOME} zoom={7.6} theme={resolvedTheme === "dark" ? "dark" : "light"}>
          {all.map((v) =>
            v.bridge.lon != null && v.bridge.lat != null ? (
              <MapMarker
                key={v.bridge.structure_number}
                longitude={v.bridge.lon}
                latitude={v.bridge.lat}
                onClick={() => select(v.bridge.structure_number)}
              >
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
          <FlyTo view={view} />
          <MapControls position="top-right" showZoom />
        </Map>

        <div className="glass absolute right-14 top-3 z-10 hidden items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium lg:flex">
          {LEGEND.map((l) => (
            <span key={l.a} className="flex items-center gap-1.5">
              <AttentionDot attention={l.a} />
              {l.label}
            </span>
          ))}
        </div>

        {/* detail panel (desktop) */}
        <aside
          aria-label="Bridge details"
          aria-hidden={!open}
          className={cn(
            "absolute inset-y-0 left-0 z-20 hidden w-[460px] flex-col border-r bg-background shadow-2xl transition-transform duration-200 ease-[var(--ease-standard)] md:flex",
            open ? "translate-x-0" : "pointer-events-none -translate-x-full"
          )}
        >
          {view ? <FtDetail key={view.bridge.structure_number} view={view} approved={approved} onOpenDraft={setDraft} onClose={() => select(null)} /> : null}
        </aside>

        <div className="absolute right-3 bottom-3 z-30 hidden md:block">
          <FtChat bridges={all} selected={view} onSelect={select} open={chatOpen} onOpenChange={setChatOpen} />
        </div>
      </div>

      {/* detail (phones): full-screen overlay */}
      {open && view ? (
        <div className="fixed inset-0 z-40 flex flex-col bg-background md:hidden">
          <FtDetail key={`m-${view.bridge.structure_number}`} view={view} approved={approved} onOpenDraft={setDraft} onClose={() => select(null)} />
        </div>
      ) : null}
      <div className="fixed right-3 bottom-3 z-50 md:hidden">
        <FtChat bridges={all} selected={view} onSelect={select} open={chatOpen} onOpenChange={setChatOpen} />
      </div>

      <FtDraftSheet
        draft={draft}
        approved={draft ? approved.has(draft.draft_id) : false}
        sources={draft && view ? draftSources(draft, findingIndex(view)) : []}
        onClose={() => setDraft(null)}
        onApprove={approve}
      />

      <Sheet open={logOpen} onOpenChange={setLogOpen}>
        <SheetContent className="flex flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Approvals</SheetTitle>
            <SheetDescription>Saved in this browser. Nothing is sent.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4">
            {log.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No approvals yet.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {[...log].reverse().map((e, i) => (
                  <li key={i} className="flex flex-col py-2">
                    <span className="text-[0.8125rem] font-medium">{e.title}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {e.action === "UNDONE" ? "Undone" : "Approved, not sent"} · {e.bdept} · {e.at.slice(0, 16).replace("T", " ")}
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
    </AuditProvider>
  )
}
