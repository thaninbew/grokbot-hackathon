"use client"

import { CheckIcon, CopyIcon, EyeIcon, PencilIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Logo } from "@/components/app/ft-brand"
import { DocView } from "@/components/app/ft-doc"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import type { Draft } from "@/lib/contract"
import { DRAFT_KIND } from "@/lib/ft"

export function FtDraftSheet({
  draft,
  approved,
  onClose,
  onApprove,
}: {
  draft: Draft | null
  approved: boolean
  onClose: () => void
  onApprove: (d: Draft, body: string) => void
}) {
  return (
    <Sheet open={!!draft} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex flex-col gap-0 bg-muted p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {draft ? <DraftBody key={draft.draft_id} draft={draft} approved={approved} onApprove={onApprove} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function DraftBody({ draft, approved, onApprove }: { draft: Draft; approved: boolean; onApprove: (d: Draft, body: string) => void }) {
  const [body, setBody] = useState(draft.body_markdown ?? "")
  const [editing, setEditing] = useState(false)
  return (
    <>
      <div className="flex items-center gap-2 border-b bg-background px-5 py-3 pr-12">
        <SheetTitle className="text-sm font-semibold">{DRAFT_KIND[draft.kind]}</SheetTitle>
        {approved ? <Badge variant="success">Approved, not sent</Badge> : <Badge variant="secondary">Draft for review</Badge>}
        <SheetDescription className="sr-only">{draft.title}</SheetDescription>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setEditing((e) => !e)}>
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
          </article>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t bg-background px-5 py-3">
        <span className="mr-auto text-xs text-muted-foreground">Nothing is sent. Approving records your sign-off.</span>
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
      </div>
    </>
  )
}
