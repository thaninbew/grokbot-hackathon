"use client"

import { CheckIcon, CopyIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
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
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-xl">
        {draft ? <DraftBody key={draft.draft_id} draft={draft} approved={approved} onApprove={onApprove} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function DraftBody({ draft, approved, onApprove }: { draft: Draft; approved: boolean; onApprove: (d: Draft, body: string) => void }) {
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
