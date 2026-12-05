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
  const [ask, setAsk] = useState<AskQuery | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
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
  const entries = useMemo(
    () => [...(data ? sampleLog(data) : []), ...log].sort((a, b) => a.at.localeCompare(b.at)),
    [data, log]
  )
  const decisions = useMemo(() => latestDecisions(entries), [entries])
  const view = all.find((v) => v.bridge.structure_number === selected)
  const open = !!view
  const visible = new Set(list.map((v) => v.bridge.structure_number))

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
    toast(`${decisionLabel(entry)} · ${CURRENT_USER.name}`, {
      description: d.title,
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
            <Button variant="ghost" size="sm" onClick={() => setLogOpen(true)} aria-label="Decisions" title="Decisions">
              <HistoryIcon aria-hidden="true" />
              {decisions.size ? decisions.size : null}
            </Button>
            {open ? null : <ThemeToggle />}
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
                <p className="mt-3 text-xs text-muted-foreground">Demo profile. Signs every decision.</p>
              </PopoverContent>
            </Popover>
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
          {view ? <FtDetail key={view.bridge.structure_number} view={view} decisions={decisions} onOpenDraft={setDraft} onClose={() => select(null)} /> : null}
        </aside>

        <div className="absolute right-3 bottom-3 z-30 hidden md:block">
          <FtChat bridges={all} selected={view} onSelect={select} open={chatOpen} onOpenChange={setChatOpen} towns={towns} filter={ask} onFilter={setAsk} />
        </div>
      </div>

      {/* detail (phones): full-screen overlay */}
      {open && view ? (
        <div className="fixed inset-0 z-40 flex flex-col bg-background md:hidden">
          <FtDetail key={`m-${view.bridge.structure_number}`} view={view} decisions={decisions} onOpenDraft={setDraft} onClose={() => select(null)} />
        </div>
      ) : null}
      <div className="fixed right-3 bottom-3 z-50 md:hidden">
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
            <SheetDescription>Saved in this browser. Nothing is sent.</SheetDescription>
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
