import { CircleCheckIcon, CircleDotIcon, EyeIcon, FileTextIcon, LinkIcon, TriangleAlertIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Attention, FindingStatus, SourceRef } from "@/lib/contract"
import { ATTENTION, LABEL_TEXT, STATUS, sourceHref, sourceText } from "@/lib/ft"
import { cn } from "@/lib/utils"

const ATT_STYLE = {
  critical: { variant: "critical", Icon: TriangleAlertIcon, dot: "bg-critical" },
  watch: { variant: "warning", Icon: EyeIcon, dot: "bg-warning" },
  new: { variant: "outline", Icon: CircleDotIcon, dot: "bg-muted-foreground" },
  cleared: { variant: "success", Icon: CircleCheckIcon, dot: "bg-success" },
} as const

export function AttentionBadge({ attention, className }: { attention: Attention; className?: string }) {
  const a = ATTENTION[attention]
  const { variant, Icon } = ATT_STYLE[a.flag]
  return (
    <Badge variant={variant} className={className}>
      <Icon data-icon="inline-start" aria-hidden="true" />
      {a.label}
    </Badge>
  )
}

const TIER_VARIANT = { P0: "critical", P1: "warning", P2: "outline", P3: "secondary" } as const

// Priority tier from followthrough/priority.py (extra.priority). Tooltip shows the rule that fired.
export function TierChip({ priority }: { priority?: { tier?: string; reason?: string } | null }) {
  const t = priority?.tier as keyof typeof TIER_VARIANT | undefined
  if (!t || !(t in TIER_VARIANT)) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant={TIER_VARIANT[t]} className="font-mono">{t}</Badge>
      </TooltipTrigger>
      <TooltipContent>{priority?.reason ? `${t} because ${priority.reason}` : t}</TooltipContent>
    </Tooltip>
  )
}

export function AttentionDot({ attention, selected }: { attention: Attention; selected?: boolean }) {
  const a = ATTENTION[attention]
  return (
    <span
      aria-label={a.label}
      className={cn(
        "block rounded-full border-2 border-white shadow-sm transition-transform duration-150 dark:border-background",
        ATT_STYLE[a.flag].dot,
        a.flag === "critical" ? "size-4" : a.flag === "watch" ? "size-3" : "size-2.5",
        selected && "scale-150 ring-3 ring-ring/60"
      )}
    />
  )
}

export function StatusBadge({ status }: { status: FindingStatus }) {
  const s = STATUS[status]
  return <Badge variant={s.tone}>{s.label}</Badge>
}

/** Every claim links to its source: PDFs open at the page, CSV rows show file and row. */
export function SourceLink({ source, className }: { source: SourceRef; className?: string }) {
  const href = sourceHref(source)
  const text = sourceText(source)
  const label = (
    <span className={cn("inline-flex max-w-full min-w-0 items-center gap-1 text-xs text-muted-foreground", className)}>
      {href?.startsWith("http") ? <LinkIcon className="size-3" aria-hidden="true" /> : <FileTextIcon className="size-3" aria-hidden="true" />}
      <span className="min-w-0 truncate underline-offset-2 hover:underline">{text}</span>
      <span className="shrink-0 rounded bg-muted px-1 text-[0.625rem]">{LABEL_TEXT[source.label]}</span>
    </span>
  )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="flex min-w-0 max-w-full">
            {label}
          </a>
        ) : (
          <span className="flex min-w-0 max-w-full cursor-default">{label}</span>
        )}
      </TooltipTrigger>
      <TooltipContent className="max-w-80">{source.quote ?? source.note ?? source.file}</TooltipContent>
    </Tooltip>
  )
}
