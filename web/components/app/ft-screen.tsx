"use client"

import { DownloadIcon, HistoryIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { AttentionDot } from "@/components/app/ft-bits"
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
import { loadDataset, logToCsv, nameOf, plainOf, useApprovals, type LogEntry } from "@/lib/ft"

const HOME: [number, number] = [-71.9, 42.38]

function FlyTo({ view }: { view: BridgeView | undefined }) {
  const { map } = useMap()
  const lon = view?.bridge.lon
  const lat = view?.bridge.lat
  useEffect(() => {
    if (!map) return
    if (lon != null && lat != null) map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 13), duration: 800 })
    else map.flyTo({ center: HOME, zoom: 7.6, duration: 800 })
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
  const { log, save, approved } = useApprovals()

  useEffect(() => {
    loadDataset()
      .then(setData)
      .catch((e) => setError(String(e)))
  }, [])

  const all = useMemo(() => data?.bridges ?? [], [data])
  const list = useMemo(() => {
    const s = search.trim().toLowerCase()
    return all.filter(
      (v) =>
        matchesFilter(v, filter) &&
        (!s ||
          `${nameOf(v)} ${v.bridge.bdept} ${v.bridge.facility_carried} ${v.bridge.feature_intersected} ${v.bridge.town}`
            .toLowerCase()
            .includes(s))
    )
  }, [all, filter, search])
  const view = all.find((v) => v.bridge.structure_number === selected)
  const visible = new Set(list.map((v) => v.bridge.structure_number))

  function select(sn: string | null) {
    setSelected(sn)
    document.getElementById("ft-panel")?.scrollTo({ top: 0 })
  }

  function approve(d: Draft, body: string) {
    const entry: LogEntry = {
      at: new Date().toISOString(),
      draft_id: d.draft_id,
      bdept: view?.bridge.bdept ?? d.structure_number,
      title: d.title,
      action: "APPROVED_NOT_SENT",
      body,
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
    a.download = "follow-through-approvals.csv"
    a.click()
  }

  return (
    <div className="flex h-svh flex-col md:flex-row">
      {/* left: text */}
      <section
        id="ft-panel"
        aria-label="Bridges"
        className="order-2 flex min-h-0 flex-1 flex-col bg-background md:order-1 md:w-[440px] md:flex-none md:border-r lg:w-[480px]"
      >
        <header className="flex items-center gap-2 border-b px-4 py-2.5">
          <Link href="/" className="flex flex-col">
            <span className="text-sm font-semibold tracking-tight">Follow-Through</span>
            <span className="text-xs text-muted-foreground">Inspection fixes, tracked until done</span>
          </Link>
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setLogOpen(true)}>
              <HistoryIcon aria-hidden="true" /> Approvals{approved.size ? ` (${approved.size})` : ""}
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
          <div className="flex flex-col gap-3 p-5">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-16 w-full" />
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : view ? (
          <FtDetail
            key={view.bridge.structure_number}
            view={view}
            approved={approved}
            onOpenDraft={setDraft}
            onBack={() => select(null)}
          />
        ) : (
          <FtQueue
            all={all}
            bridges={list}
            summary={data.summary}
            filter={filter}
            onFilter={setFilter}
            search={search}
            onSearch={setSearch}
            onSelect={select}
          />
        )}
      </section>

      {/* right: map */}
      <div className="relative order-1 h-56 shrink-0 md:order-2 md:h-auto md:flex-1">
        <Map center={HOME} zoom={7.6} theme={resolvedTheme === "dark" ? "dark" : "light"}>
          {all.map((v) =>
            v.bridge.lon != null && v.bridge.lat != null ? (
              <MapMarker
                key={v.bridge.structure_number}
                longitude={v.bridge.lon}
                latitude={v.bridge.lat}
                onClick={() => select(v.bridge.structure_number)}
              >
                <MarkerContent className={visible.has(v.bridge.structure_number) || view ? "" : "opacity-25"}>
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
          <MapControls position="bottom-right" showZoom />
        </Map>
        <div className="glass absolute bottom-3 left-3 z-10 hidden items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium md:flex">
          {LEGEND.map((l) => (
            <span key={l.a} className="flex items-center gap-1.5">
              <AttentionDot attention={l.a} />
              {l.label}
            </span>
          ))}
        </div>
      </div>

      <FtDraftSheet
        draft={draft}
        approved={draft ? approved.has(draft.draft_id) : false}
        onClose={() => setDraft(null)}
        onApprove={approve}
      />

      <Sheet open={logOpen} onOpenChange={setLogOpen}>
        <SheetContent className="flex w-full flex-col sm:max-w-md">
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
  )
}
