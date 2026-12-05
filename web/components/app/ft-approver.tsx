"use client"

import { UserRoundCheckIcon } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Approver } from "@/lib/ft"

/** Asks who is signing off. Stored in this browser only; it stands in for a real sign-in. */
export function ApproverDialog({
  open,
  initial,
  onOpenChange,
  onSave,
}: {
  open: boolean
  initial: Approver | null
  onOpenChange: (o: boolean) => void
  onSave: (a: Approver) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open ? <ApproverForm initial={initial} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function ApproverForm({ initial, onSave }: { initial: Approver | null; onSave: (a: Approver) => void }) {
  const [name, setName] = useState(initial?.name ?? "")
  const [role, setRole] = useState(initial?.role ?? "District Bridge Engineer, District 6")
  const ok = name.trim().length > 1 && role.trim().length > 1
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSave({ name: name.trim(), role: role.trim() })
      }}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <UserRoundCheckIcon className="size-5 text-muted-foreground" aria-hidden="true" /> Who is approving?
        </DialogTitle>
        <DialogDescription>Every approval is recorded with your name and role, for the audit trail.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="approver-name">Name</Label>
        <Input id="approver-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jordan Lee" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="approver-role">Role</Label>
        <Input id="approver-role" value={role} onChange={(e) => setRole(e.target.value)} />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!ok}>
          Save and approve
        </Button>
      </DialogFooter>
    </form>
  )
}
