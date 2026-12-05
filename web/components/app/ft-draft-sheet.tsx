"use client"

import { CheckIcon, CopyIcon, EyeIcon, FileCogIcon, PencilIcon, SparklesIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { AuditButton } from "@/components/app/audit-trail"
import { SourceLink } from "@/components/app/ft-bits"
import { Logo } from "@/components/app/ft-brand"
import { DocView } from "@/components/app/ft-doc"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { when } from "@/lib/audit"
import type { Draft, SourceRef } from "@/lib/contract"
import { DRAFT_KIND, decisionLabel, writtenBy, type LogEntry } from "@/lib/ft"
import { reviewerLabel } from "@/lib/reviewers"

type Decide = {
  onApprove: (d: Draft, body: string) => void
  onReject: (d: Draft, body: string, reason: string) => void
}

export function FtDraftSheet({
  draft,
  decision,
  sources,
  onClose,
  onApprove,
  onReject,
}: {
  draft: Draft | null
  decision: LogEntry | null
  sources: SourceRef[]
  onClose: () => void
} & Decide) {
  return (
    <Sheet open={!!draft} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex flex-col gap-0 bg-muted p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {draft ? (
          <DraftBody key={draft.draft_id} draft={draft} decision={decision} sources={sources} onApprove={onApprove} onReject={onReject} />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function DraftBody({
  draft,
  decision,
  sources,
  onApprove,
  onReject,
}: { draft: Draft; decision: LogEntry | null; sources: SourceRef[] } & Decide) {
  const [body, setBody] = useState(draft.body_markdown ?? "")
  const [editing, setEditing] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState("")
  const decided = !!decision
  return (
    <>
      <div className="flex items-center gap-2 border-b bg-background px-5 py-3 pr-12">
        <SheetTitle className="text-sm font-semibold">{DRAFT_KIND[draft.kind]}</SheetTitle>
        {!decision ? (
          <Badge variant="secondary">Draft for review</Badge>
        ) : decision.action === "REJECTED" ? (
          <Badge variant="critical">Rejected</Badge>
        ) : (
          <Badge variant="success">{decision.edited ? "Approved with edits" : "Approved, not sent"}</Badge>
        )}
        <SheetDescription className="sr-only">{draft.title}</SheetDescription>
        <Button variant="ghost" size="sm" className="ml-auto" disabled={decided} onClick={() => setEditing((e) => !e)}>
          {editing ? <EyeIcon aria-hidden="true" /> : <PencilIcon aria-hidden="true" />}
          {editing ? "Preview" : "Edit"}
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        {editing ? (
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            aria-label="Draft text"
            className="h-full min-h-[32rem] resize-none bg-background font-mono text-xs leading-relaxed md:text-xs"
          />
        ) : (
          <article className="mx-auto max-w-[40rem] rounded-xl border bg-background p-6 shadow-sm sm:p-9">
            <div className="mb-6 flex items-center justify-between gap-3 border-b pb-4">
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <Logo size={20} /> Prepared with Hindsight
              </span>
              <span className="font-mono text-[0.6875rem] text-muted-foreground">{draft.draft_id}</span>
            </div>
            <DocView markdown={body} />
            <Stamp draft={draft} sources={sources} decision={decision} />
          </article>
        )}
      </div>

      {rejecting && !decided ? (
        <form
          className="flex items-center gap-2 border-t bg-background px-5 py-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (reason.trim()) onReject(draft, body, reason.trim())
          }}
        >
          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" aria-label="Reject reason" />
          <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={!reason.trim()}>
            <XIcon aria-hidden="true" /> Reject
          </Button>
        </form>
      ) : (
        <div className="flex items-center justify-end gap-2 border-t bg-background px-5 py-3">
          <span className="mr-auto text-xs text-muted-foreground">Nothing is sent. Your decision is signed with your name.</span>
          <Button
            variant="outline"
            onClick={() => {
              navigator.clipboard.writeText(body)
              toast("Copied")
            }}
          >
            <CopyIcon aria-hidden="true" /> Copy
          </Button>
          <Button variant="outline" disabled={decided} onClick={() => setRejecting(true)}>
            <XIcon aria-hidden="true" /> Reject
          </Button>
          <Button disabled={decided} onClick={() => onApprove(draft, body)}>
            <CheckIcon aria-hidden="true" /> {decision && decision.action !== "REJECTED" ? "Approved" : "Approve"}
          </Button>
        </div>
      )}
    </>
  )
}

function Stamp({ draft, sources, decision }: { draft: Draft; sources: SourceRef[]; decision: LogEntry | null }) {
  const writer = writtenBy(draft.created_by)
  const WriterIcon = writer.model ? SparklesIcon : FileCogIcon
  const date = draft.created_at?.slice(0, 10)
  return (
    <dl aria-label="Provenance" className="mt-8 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5 border-t pt-4 text-xs">
      <dt className="text-muted-foreground">Written by</dt>
      <dd className="flex flex-wrap items-center gap-x-2">
        <span className="inline-flex items-center gap-1">
          <WriterIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
          {writer.label}
        </span>
        {date ? <span className="font-mono text-muted-foreground">{date}</span> : null}
        <AuditButton recordId={draft.audit_record_id} />
      </dd>
      <dt className="text-muted-foreground">Sources</dt>
      <dd className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
        {sources.length ? sources.map((s, i) => <SourceLink key={i} source={s} />) : <span className="text-muted-foreground">not in the data</span>}
      </dd>
      <dt className="text-muted-foreground">Reviewed by</dt>
      <dd className="flex min-w-0 flex-col">
        {decision ? (
          <>
            <span>
              {reviewerLabel(decision)} <span className="text-muted-foreground">· {decisionLabel(decision)} · {when(decision.at)}</span>
            </span>
            {decision.reason ? <span className="text-muted-foreground">“{decision.reason}”</span> : null}
          </>
        ) : (
          <span className="text-muted-foreground">Not reviewed</span>
        )}
      </dd>
    </dl>
  )
}
