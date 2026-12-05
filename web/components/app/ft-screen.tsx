"use client"

import { DownloadIcon, HistoryIcon, ReceiptTextIcon } from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { AuditProvider } from "@/components/app/audit-trail"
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
import { draftSources, findingIndex, loadDataset, logToCsv, useApprovals, type LogEntry } from "@/lib/ft"

function FlyTo({ lon, lat }: { lon?: number | null; lat?: number | null }) {
  const { map } = useMap()
  useEffect(() => {
    if (map && lon != null && lat != null) map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 11), duration: 800 })
  }, [map, lon, lat])
  return null
}

function Stat({ n, label, tone }: { n: number | string | null | undefined; label: string; tone?: string }) {
  return (
    <div className="flex items-baseline gap-1.5 px-2">
      <span className={`font-mono text-base font-semibold ${tone ?? ""}`}>{n ?? "—"}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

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
      .then((d) => {
        setData(d)
        const all = d.bridges ?? []
        const demo = all.find((v) => v.bridge.bdept === "B-16-061") ?? all[0]
        setSelected(demo?.bridge.structure_number ?? null)
      })
      .catch((e) => setError(String(e)))
  }, [])

  const list = useMemo(() => {
    const s = search.trim().toLowerCase()
    return (data?.bridges ?? []).filter(
      (v) =>
        matchesFilter(v, filter) &&
        (!s ||
          `${v.bridge.bdept} ${v.bridge.facility_carried} ${v.bridge.feature_intersected} ${v.bridge.town}`
            .toLowerCase()
            .includes(s))
    )
  }, [data, filter, search])
  const view: BridgeView | undefined = data?.bridges?.find((v) => v.bridge.structure_number === selected)
  const visible = new Set(list.map((v) => v.bridge.structure_number))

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
    a.download = "follow-through-approvals.csv"
    a.click()
  }

  const s = data?.summary

  return (
    <AuditProvider>
    <div className="relative isolate flex min-h-svh flex-col gap-3 p-3 md:block md:h-svh md:overflow-hidden md:p-0">
      <div className="relative h-72 overflow-hidden rounded-2xl border md:absolute md:inset-0 md:h-auto md:rounded-none md:border-0">
        <Map center={[-71.9, 42.38]} zoom={7.6} theme={resolvedTheme === "dark" ? "dark" : "light"}>
          {(data?.bridges ?? []).map((v) =>
            v.bridge.lon != null && v.bridge.lat != null ? (
              <MapMarker
                key={v.bridge.structure_number}
                longitude={v.bridge.lon}
                latitude={v.bridge.lat}
                onClick={() => setSelected(v.bridge.structure_number)}
              >
                <MarkerContent className={visible.has(v.bridge.structure_number) ? "" : "opacity-25"}>
                  <AttentionDot attention={v.attention ?? "NONE"} selected={v.bridge.structure_number === selected} />
                </MarkerContent>
                <MarkerTooltip>
                  {v.bridge.bdept} · {v.bridge.facility_carried}
                </MarkerTooltip>
              </MapMarker>
            ) : null
          )}
          <FlyTo lon={view?.bridge.lon} lat={view?.bridge.lat} />
          <MapControls position="bottom-right" showZoom className="bottom-3 md:right-[27rem]" />
        </Map>
      </div>

      {/* top bar: headline numbers (the third floating panel) */}
      <header className="glass z-10 flex flex-wrap items-center gap-1 rounded-xl p-1.5 md:absolute md:top-3 md:right-[27rem] md:left-[372px]">
        <Link href="/" className="px-2 text-sm font-semibold tracking-tight">
          Follow-Through
        </Link>
        {s ? (
          <>
            <Stat n={s.possible_critical} label="critical?" tone="text-critical-fg" />
            <Stat n={s.recommended_not_done} label="not done" tone="text-warning-fg" />
            <Stat n={s.worsened} label="worse" />
            <Stat n={`${s.poor_bridges_unfunded}/${s.poor_bridges_total}`} label="Poor, no STIP" />
            <Stat n={s.reports_read} label="reports" />
          </>
        ) : (
          <Skeleton className="h-6 w-72" />
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link href="/audit">
              <ReceiptTextIcon aria-hidden="true" /> AI Audit
            </Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setLogOpen(true)}>
            <HistoryIcon aria-hidden="true" /> Log {approved.size ? `(${approved.size})` : ""}
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {error ? (
        <Alert variant="destructive" className="z-10 md:absolute md:top-20 md:left-3 md:w-[348px]">
          <AlertTitle>No dataset</AlertTitle>
          <AlertDescription>Run the pipeline build, then reload.</AlertDescription>
        </Alert>
      ) : !data ? (
        <div className="glass z-10 flex flex-col gap-2 rounded-2xl p-4 md:absolute md:top-3 md:bottom-3 md:left-3 md:w-[348px]">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <FtQueue
          bridges={list}
          filter={filter}
          onFilter={setFilter}
          search={search}
          onSearch={setSearch}
          selected={selected}
          onSelect={setSelected}
          className="h-96 md:absolute md:top-3 md:bottom-3 md:left-3 md:h-auto md:w-[348px]"
        />
      )}

      {view ? (
        <FtDetail
          key={view.bridge.structure_number}
          view={view}
          approved={approved}
          onOpenDraft={setDraft}
          className="min-h-[36rem] md:absolute md:top-3 md:right-3 md:bottom-3 md:min-h-0 md:w-[25.5rem]"
        />
      ) : null}

      <FtDraftSheet
        draft={draft}
        approved={draft ? approved.has(draft.draft_id) : false}
        sources={draft && view ? draftSources(draft, findingIndex(view)) : []}
        onClose={() => setDraft(null)}
        onApprove={approve}
      />

      <Sheet open={logOpen} onOpenChange={setLogOpen}>
        <SheetContent className="flex w-full flex-col sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Approvals</SheetTitle>
            <SheetDescription>Stored in this browser. Nothing is sent.</SheetDescription>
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
