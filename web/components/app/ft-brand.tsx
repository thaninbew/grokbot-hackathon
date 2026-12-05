"use client"

import { CircleHelpIcon } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn, withBasePath } from "@/lib/utils"

export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static brand mark
    <img src={withBasePath("/hindsight.svg")} alt="" width={size} height={size} className={cn("shrink-0 rounded-md", className)} />
  )
}

export function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Logo size={compact ? 26 : 30} />
      {compact ? null : <span className="truncate text-callout font-semibold tracking-tight">Hindsight</span>}
    </span>
  )
}

export function AppHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b bg-background">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
        <Link href="/bridges" aria-label="Bridges" className="flex min-w-0">
          <Wordmark />
        </Link>
        <span aria-hidden="true" className="h-4 w-px bg-border" />
        <h1 className="truncate text-sm text-muted-foreground">{title}</h1>
        <div className="ml-auto flex shrink-0 items-center gap-2">{children}</div>
      </div>
    </header>
  )
}

export const LABEL_RULES: { label: string; tone: string; text: string }[] = [
  {
    label: "Urgent",
    tone: "bg-critical",
    text: "The inspector rated a problem Critical, used words like “load path compromised” or “voids forming”, or asked for Immediate action. An engineer should look at it today.",
  },
  {
    label: "Getting worse",
    tone: "bg-warning",
    text: "The same problem was in the last report, and now it is more serious, more urgent, more than 10% bigger, or that part of the bridge got a lower rating.",
  },
  {
    label: "Not fixed",
    tone: "bg-warning",
    text: "The same problem was in the last report, nothing changed, and no matching repair was logged in between.",
  },
  {
    label: "Repaired, but back",
    tone: "bg-warning",
    text: "A matching repair was logged after the last report, yet the inspector reported the problem again.",
  },
  {
    label: "To schedule",
    tone: "bg-muted-foreground",
    text: "New problems that should be fixed in the next maintenance cycle or sooner.",
  },
  {
    label: "Minor only",
    tone: "bg-success",
    text: "Only routine upkeep items.",
  },
]

export function LabelsHelp({ className }: { className?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className={cn("text-muted-foreground", className)}>
          <CircleHelpIcon aria-hidden="true" /> How labels work
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)]">
        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold">How Hindsight labels a bridge</p>
          <ul className="flex flex-col gap-2.5">
            {LABEL_RULES.map((r) => (
              <li key={r.label} className="flex gap-2.5">
                <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", r.tone)} />
                <p className="text-body leading-snug">
                  <span className="font-semibold">{r.label}.</span> {r.text}
                </p>
              </li>
            ))}
          </ul>
          <p className="border-t pt-2.5 text-xs text-muted-foreground">
            “The same problem” means the same part of the bridge, described in at least 85% of the same words. A bridge
            shows its most serious label. No AI is used for labels; they come from fixed rules.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  )
}
