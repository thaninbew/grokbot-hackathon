"use client"

import { ArrowLeftIcon, DownloadIcon, ReceiptTextIcon, SearchIcon } from "lucide-react"
import Link from "next/link"
import { useMemo, useState } from "react"

import { AuditProvider, DecisionBadge, useAudit } from "@/components/app/audit-trail"
import { ThemeToggle } from "@/components/theme-toggle"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { DECISION_LABEL, answerText, auditToCsv, decisionFor, downloadText, modelName, tokens, usd, when } from "@/lib/audit"
import type { LlmAuditRecord, LlmDecision } from "@/lib/contract"

const ALL = "all"

function Filter({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className="min-w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All {label.toLowerCase()}</SelectItem>
        {options.map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Total({ n, label }: { n: string | number; label: string }) {
  return (
    <div className="flex flex-col">
      <span className="font-mono text-2xl font-semibold tracking-tight">{n}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

const uniq = (xs: string[]) => [...new Set(xs)].sort()

function AuditList() {
  const { log, error, approvedAt, open } = useAudit()
  const [q, setQ] = useState("")
  const [bridge, setBridge] = useState(ALL)
  const [purpose, setPurpose] = useState(ALL)
  const [model, setModel] = useState(ALL)
  const [decision, setDecision] = useState(ALL)
  const records = useMemo(() => log?.records ?? [], [log])

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return records.filter((r) => {
      const d = decisionFor(r, approvedAt).decision
      const hay = `${r.record_id} ${r.purpose} ${r.model} ${(r.bdepts ?? []).join(" ")} ${answerText(r) ?? ""} ${r.user_prompt ?? ""}`.toLowerCase()
      return (
        (bridge === ALL || (r.bdepts ?? []).includes(bridge)) &&
        (purpose === ALL || r.purpose === purpose) &&
        (model === ALL || r.model === model) &&
        (decision === ALL || d === decision) &&
        (!s || hay.includes(s))
      )
    })
  }, [records, approvedAt, q, bridge, purpose, model, decision])

  const cost = rows.reduce((a, r) => a + (r.cost_usd ?? 0), 0)
  const tok = rows.reduce((a, r) => a + tokens(r), 0)

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>No audit file</AlertTitle>
        <AlertDescription>Run the pipeline build, then reload.</AlertDescription>
      </Alert>
    )
  }
  if (!log) return <Skeleton className="h-64 w-full" />

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <Total n={rows.length} label="calls" />
        <Total n={tok.toLocaleString()} label="tokens" />
        <Total n={usd(cost)} label="cost" />
        <Button className="ml-auto" disabled={rows.length === 0} onClick={() => downloadText("follow-through-llm-audit.csv", auditToCsv(rows, approvedAt))}>
          <DownloadIcon aria-hidden="true" /> Export CSV
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="h-8 w-full sm:w-64">
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput placeholder="Search" aria-label="Search audit trail" value={q} onChange={(e) => setQ(e.target.value)} />
        </InputGroup>
        <Filter label="Bridges" value={bridge} onChange={setBridge} options={uniq(records.flatMap((r) => r.bdepts ?? [])).map((b) => [b, b])} />
        <Filter label="Purposes" value={purpose} onChange={setPurpose} options={uniq(records.map((r) => r.purpose)).map((p) => [p, p])} />
        <Filter label="Models" value={model} onChange={setModel} options={uniq(records.map((r) => r.model)).map((m) => [m, modelName(m)])} />
        <Filter
          label="Decisions"
          value={decision}
          onChange={setDecision}
          options={(Object.keys(DECISION_LABEL) as LlmDecision[]).map((d) => [d, DECISION_LABEL[d]])}
        />
      </div>
      {rows.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ReceiptTextIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No calls match</EmptyTitle>
            <EmptyDescription>Clear a filter to see more.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Bridge</TableHead>
              <TableHead>Purpose</TableHead>
              <TableHead className="w-full">Answer</TableHead>
              <TableHead>Model</TableHead>
              <TableHead className="text-right">Cost</TableHead>
              <TableHead>Decision</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r: LlmAuditRecord) => (
              <TableRow
                key={r.record_id}
                tabIndex={0}
                aria-label={`Open audit record ${r.record_id}`}
                onClick={() => open(r.record_id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && open(r.record_id)}
                className="cursor-pointer"
              >
                <TableCell className="text-xs whitespace-nowrap text-muted-foreground">{when(r.created_at)}</TableCell>
                <TableCell className="font-mono text-xs">{(r.bdepts ?? []).join(", ")}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">{r.purpose}</TableCell>
                <TableCell className="max-w-0 min-w-56 truncate text-[0.8125rem]">{r.error ? `Not used: ${r.error}` : answerText(r) ?? "No answer"}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">{modelName(r.model)}</TableCell>
                <TableCell className="text-right font-mono text-xs">{usd(r.cost_usd)}</TableCell>
                <TableCell>
                  <DecisionBadge d={decisionFor(r, approvedAt)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

export function AuditScreen() {
  return (
    <AuditProvider>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 md:px-8 md:py-10">
        <header className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" aria-label="Back to bridges">
            <Link href="/bridges">
              <ArrowLeftIcon aria-hidden="true" />
            </Link>
          </Button>
          <h1 className="text-xl font-semibold tracking-tight">Audit trail</h1>
          <span className="hidden text-sm text-muted-foreground sm:inline">Every LLM call, newest first</span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <AuditList />
      </main>
    </AuditProvider>
  )
}
