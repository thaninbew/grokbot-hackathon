import { CircleCheckIcon, EyeIcon, TriangleAlertIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { Flag } from "@/lib/bridges"

export const FLAGS = {
  critical: { label: "Critical", variant: "critical", Icon: TriangleAlertIcon, dot: "bg-critical" },
  watch: { label: "Watch", variant: "warning", Icon: EyeIcon, dot: "bg-warning" },
  cleared: { label: "Cleared", variant: "success", Icon: CircleCheckIcon, dot: "bg-success" },
} as const

export function FlagBadge({ flag, className }: { flag: Flag; className?: string }) {
  const { label, variant, Icon } = FLAGS[flag]
  return (
    <Badge variant={variant} className={className}>
      <Icon data-icon="inline-start" aria-hidden="true" />
      {label}
    </Badge>
  )
}

export function BridgeId({ id, className }: { id: string; className?: string }) {
  return <span className={cn("font-mono text-[0.8125rem] tracking-tight", className)}>{id}</span>
}

export function FlagDot({ flag, selected, large }: { flag: Flag; selected?: boolean; large?: boolean }) {
  return (
    <span
      className={cn(
        "block rounded-full border-2 border-white shadow-sm transition-transform duration-150 dark:border-background",
        FLAGS[flag].dot,
        large ? "size-4" : "size-3",
        flag === "cleared" && !large && "size-2.5",
        selected && "scale-125 ring-3 ring-ring/60"
      )}
    />
  )
}
