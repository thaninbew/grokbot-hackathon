"use client"

import {
  BotIcon, ChevronDownIcon, CircleCheckIcon, CircleDashedIcon, CircleXIcon, FileTextIcon, PencilIcon, ReceiptTextIcon,
  SparklesIcon, TriangleAlertIcon,
} from "lucide-react"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  DECISION_LABEL, decisionFor, loadAudit, modelName, seconds, summaryLine, usd, when, type EffectiveDecision,
} from "@/lib/audit"
import type { LlmAuditLog, LlmAuditRecord, LlmDecision } from "@/lib/contract"
import { readApprovalLog, sourceHref, type LogEntry } from "@/lib/ft"
import { cn } from "@/lib/utils"

type AuditCtx = {
  log: LlmAuditLog | null
  error: string | null
  byId: Map<string, LlmAuditRecord>
  approvedAt: Map<string, string>
  open: (id: string) => void
}

const Ctx = createContext<AuditCtx | null>(null)

export function useAudit(): AuditCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error("useAudit needs <AuditProvider>")
  return c
}

export function AuditProvider({ children }: { children: React.ReactNode }) {
  const [log, setLog] = useState<LlmAuditLog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [approvals, setApprovals] = useState<LogEntry[]>([])

  useEffect(() => {
    loadAudit().then(setLog).catch((e) => setError(String(e)))
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate from localStorage after mount
    setApprovals(readApprovalLog())
  }, [])
  const open = useCallback((id: string) => {
    setApprovals(readApprovalLog())
    setOpenId(id)
  }, [])

  const approvedAt = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of approvals) {
      if (e.action === "APPROVED_NOT_SENT") m.set(e.draft_id, e.at)
      else m.delete(e.draft_id)
    }
    return m
  }, [approvals])
  const byId = useMemo(() => new Map((log?.records ?? []).map((r) => [r.record_id, r])), [log])
  const record = openId ? byId.get(openId) ?? null : null

  return (
    <Ctx.Provider value={{ log, error, byId, approvedAt, open }}>
      {children}
      <Sheet open={!!openId} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="flex w-full flex-col gap-0 sm:max-w-xl">
          {record ? (
            <AuditRecordBody key={record.record_id} r={record} d={decisionFor(record, approvedAt)} />
          ) : (
            <SheetHeader>
              <SheetTitle>Audit trail</SheetTitle>
              <SheetDescription>No record with id {openId} in audit.json.</SheetDescription>
            </SheetHeader>
          )}
        </SheetContent>
      </Sheet>
    </Ctx.Provider>
  )
}

/** Quiet icon button next to AI-written text. Opens that call's audit record. */
export function AuditButton({ recordId, className }: { recordId: string | null | undefined; className?: string }) {
  const { open } = useAudit()
  if (!recordId) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Audit trail"
          data-audit-id={recordId}
          onClick={() => open(recordId)}
          className={cn("size-6 shrink-0 text-muted-foreground hover:text-foreground", className)}
        >
          <ReceiptTextIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Audit trail</TooltipContent>
    </Tooltip>
  )
}

const DECISION_STYLE: Record<LlmDecision, { variant: "outline" | "success" | "warning" | "critical"; Icon: typeof CircleCheckIcon }> = {
  PENDING: { variant: "outline", Icon: CircleDashedIcon },
  APPROVED: { variant: "success", Icon: CircleCheckIcon },
  EDITED: { variant: "warning", Icon: PencilIcon },
  REJECTED: { variant: "critical", Icon: CircleXIcon },
}

export function DecisionBadge({ d }: { d: EffectiveDecision }) {
  const { variant, Icon } = DECISION_STYLE[d.decision]
  return (
    <Badge variant={variant}>
      <Icon data-icon="inline-start" aria-hidden="true" />
      {DECISION_LABEL[d.decision]}
    </Badge>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 py-4">
      <h4 className="text-xs font-semibold text-muted-foreground uppercase">{title}</h4>
      {children}
    </section>
  )
}

function humanize(key: string): string {
  const s = key.replaceAll("_", " ")
  return s[0].toUpperCase() + s.slice(1)
}

function Answer({ out }: { out: Record<string, unknown> }) {
  return (
    <div className="flex flex-col gap-3">
      {Object.entries(out).map(([k, v]) => (
        <div key={k} className="flex flex-col gap-1">
          {k !== "explanation" ? <span className="text-xs text-muted-foreground">{humanize(k)}</span> : null}
          {typeof v === "string" ? (
            <p className={cn("text-[0.8125rem] leading-relaxed", k === "explanation" && "text-sm")}>{v}</p>
          ) : Array.isArray(v) && v.every((x) => typeof x === "string") ? (
            v.length ? (
              <ul className="flex flex-col gap-1.5">
                {v.map((x, i) => (
                  <li key={i} className="border-l-2 pl-2.5 text-[0.8125rem] text-muted-foreground italic">
                    {x}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-[0.8125rem] text-muted-foreground">none</span>
            )
          ) : (
            <pre className="overflow-x-auto rounded-lg bg-muted p-2 font-mono text-xs">{JSON.stringify(v, null, 2)}</pre>
          )}
        </div>
      ))}
    </div>
  )
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0 font-mono break-all">{v}</dd>
    </>
  )
}

function AuditRecordBody({ r, d }: { r: LlmAuditRecord; d: EffectiveDecision }) {
  const [raw, setRaw] = useState(false)
  const nd = "not in the data"
  return (
    <>
      <SheetHeader className="gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="outline">
            <BotIcon data-icon="inline-start" aria-hidden="true" />
            {r.purpose}
          </Badge>
          <DecisionBadge d={d} />
        </div>
        <SheetTitle>Audit trail</SheetTitle>
        <SheetDescription className="text-[0.8125rem] leading-relaxed text-foreground">{summaryLine(r, d)}</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 divide-y overflow-y-auto px-4 pb-6">
        {r.error ? (
          <Alert variant="destructive" className="my-3">
            <TriangleAlertIcon aria-hidden="true" />
            <AlertTitle>Answer not used</AlertTitle>
            <AlertDescription>{r.error}</AlertDescription>
          </Alert>
        ) : null}
        <Section title="What it was asked">
          <p className="text-[0.8125rem]">
            <span className="text-muted-foreground">Purpose: </span>
            {r.purpose}
          </p>
          <span className="text-xs text-muted-foreground">Instructions</span>
          <p className="text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-muted-foreground">{r.system_prompt ?? nd}</p>
          <span className="text-xs text-muted-foreground">Message{r.prompt_truncated ? " (excerpt)" : ""}</span>
          <p className="rounded-lg bg-muted/60 p-2.5 text-[0.8125rem] leading-relaxed whitespace-pre-wrap">{r.user_prompt ?? nd}</p>
        </Section>
        <Section title="What it was shown">
          {(r.sources ?? []).length === 0 ? <p className="text-[0.8125rem] text-muted-foreground">No sources recorded.</p> : null}
          <ul className="flex flex-col gap-2.5">
            {(r.sources ?? []).map((s, i) => {
              const href = sourceHref(s)
              const name = `${s.file.split("/").pop()}${s.page ? `, page ${s.page}` : ""}`
              return (
                <li key={i} className="flex flex-col gap-1">
                  <span className="flex items-center gap-1.5 text-xs">
                    <FileTextIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {href ? (
                      <a href={href} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                        {name}
                      </a>
                    ) : (
                      <span>{name}</span>
                    )}
                    <span className="rounded bg-muted px-1 font-mono text-[0.625rem] uppercase">{s.label}</span>
                  </span>
                  {s.quote ? <p className="border-l-2 pl-2.5 text-[0.8125rem] text-muted-foreground italic">{s.quote}</p> : null}
                </li>
              )
            })}
          </ul>
        </Section>
        <Section title="What it answered">
          {r.output_json ? (raw ? (
            <pre className="rounded-lg bg-muted p-2.5 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">{JSON.stringify(r.output_json, null, 2)}</pre>
          ) : (
            <Answer out={r.output_json} />
          )) : (
            <p className="text-[0.8125rem] text-muted-foreground">{r.output_text ?? "No answer."}</p>
          )}
          {r.output_json ? (
            <div className="flex items-center gap-2 pt-1">
              <Switch id={`raw-${r.record_id}`} checked={raw} onCheckedChange={setRaw} size="sm" />
              <Label htmlFor={`raw-${r.record_id}`} className="text-xs font-normal text-muted-foreground">Show raw</Label>
            </div>
          ) : null}
        </Section>
        <Section title="Who decided">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[0.8125rem]">
            <dt className="text-muted-foreground">Decision</dt>
            <dd><DecisionBadge d={d} /></dd>
            <dt className="text-muted-foreground">Person</dt>
            <dd>{d.by ?? "Nobody yet"}</dd>
            <dt className="text-muted-foreground">Time</dt>
            <dd>{d.at ? when(d.at) : "Not yet"}</dd>
          </dl>
        </Section>
        <Collapsible className="py-2">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="group -ml-2 text-xs font-semibold text-muted-foreground uppercase">
              Technical details
              <ChevronDownIcon className="transition-transform duration-150 group-data-[state=open]:rotate-180" aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 pt-2 text-xs">
              <Row k="Model" v={`${modelName(r.model)} (${r.model})`} />
              <Row k="Provider" v={r.provider} />
              <Row k="Effort" v={r.effort ?? nd} />
              <Row k="Input tokens" v={r.usage?.input_tokens ?? nd} />
              <Row k="Output tokens" v={r.usage?.output_tokens ?? nd} />
              <Row k="Thinking tokens" v={r.usage?.thinking_tokens ?? "not reported separately"} />
              <Row k="Cache read" v={r.usage?.cache_read_tokens ?? nd} />
              <Row k="Cost" v={usd(r.cost_usd)} />
              <Row k="Latency" v={seconds(r.latency_ms)} />
              <Row k="Cache hit" v={r.cache_hit ? "yes" : "no"} />
              <Row k="Record id" v={r.record_id} />
              <Row k="Target" v={r.target ?? nd} />
              <Row k="Prompt SHA-256" v={r.prompt_sha256 ?? nd} />
              <Row k="Created" v={r.created_at} />
            </dl>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </>
  )
}

/** AI-written text, marked as AI, with its audit button. */
export function AiNote({ label, text, recordId, className }: { label?: string; text: string; recordId: string | null | undefined; className?: string }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-lg bg-foreground/[0.04] py-1.5 pr-1 pl-2.5", className)}>
      <SparklesIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-label="Written by AI" />
      <p className="line-clamp-3 min-w-0 flex-1 text-xs leading-relaxed" title={text}>
        {label ? <span className="font-medium">{label} </span> : null}
        <span className="text-muted-foreground">{text}</span>
      </p>
      <AuditButton recordId={recordId} className="-my-0.5" />
    </div>
  )
}
