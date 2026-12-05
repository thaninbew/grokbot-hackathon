"use client"

import { CheckIcon, CopyIcon, FileCogIcon, SparklesIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { AuditButton } from "@/components/app/audit-trail"
import { SourceLink } from "@/components/app/ft-bits"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import type { Draft, SourceRef } from "@/lib/contract"
import { DRAFT_KIND, writtenBy } from "@/lib/ft"

export function FtDraftSheet({
  draft,
  approved,
  sources,
  onClose,
  onApprove,
}: {
  draft: Draft | null
  approved: boolean
  sources: SourceRef[]
  onClose: () => void
  onApprove: (d: Draft, body: string) => void
}) {
  return (
    <Sheet open={!!draft} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-xl">
        {draft ? <DraftBody key={draft.draft_id} draft={draft} approved={approved} sources={sources} onApprove={onApprove} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function DraftBody({
  draft,
  approved,
  sources,
  onApprove,
}: {
  draft: Draft
  approved: boolean
  sources: SourceRef[]
  onApprove: (d: Draft, body: string) => void
}) {
  const [body, setBody] = useState(draft.body_markdown ?? "")
  return (
    <>
      <SheetHeader>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{DRAFT_KIND[draft.kind]}</Badge>
          {approved ? <Badge variant="success">Approved, not sent</Badge> : <Badge variant="secondary">Draft</Badge>}
        </div>
        <SheetTitle>{draft.title}</SheetTitle>
        <SheetDescription className="font-mono text-xs">{draft.draft_id}</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 px-4">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Draft text"
          className="h-full min-h-80 resize-none font-mono text-xs leading-relaxed md:text-xs"
        />
      </div>
      <Stamp draft={draft} sources={sources} />
      <SheetFooter className="flex-row justify-end gap-2">
        <Button
          variant="outline"
          onClick={() => {
            navigator.clipboard.writeText(body)
            toast("Copied")
          }}
        >
          <CopyIcon aria-hidden="true" /> Copy
        </Button>
        <Button disabled={approved} onClick={() => onApprove(draft, body)}>
          <CheckIcon aria-hidden="true" /> {approved ? "Approved" : "Approve"}
        </Button>
      </SheetFooter>
    </>
  )
}

function Stamp({ draft, sources }: { draft: Draft; sources: SourceRef[] }) {
  const writer = writtenBy(draft.created_by)
  const WriterIcon = writer.model ? SparklesIcon : FileCogIcon
  const date = draft.created_at?.slice(0, 10)
  return (
    <dl aria-label="Provenance" className="mt-3 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5 px-4 text-xs">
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
    </dl>
  )
}
