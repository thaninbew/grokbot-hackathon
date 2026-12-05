import type { Metadata } from "next"
import Link from "next/link"
import { CheckIcon, CircleAlertIcon, ExternalLinkIcon, MapIcon, PaletteIcon, SearchIcon, TextIcon, WaypointsIcon, XIcon, FileSearchIcon } from "lucide-react"

import { AISurface } from "@/components/app/ai"
import { ConfidenceMeter } from "@/components/app/confidence"
import { BulkApproveDemo, ToastDemo } from "@/components/app/design-demos"
import { BridgeId, FlagBadge } from "@/components/app/flag"
import { MapScreen } from "@/components/app/map-screen"
import { ThemeToggle } from "@/components/theme-toggle"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export const metadata: Metadata = { title: "Design system · Bridge Triage" }

const RULES_URL = "https://github.com/thaninbew/grokbot-hackathon/blob/main/web/DESIGN_RULES.md"

const PRINCIPLES = [
  { Icon: MapIcon, title: "Map is the canvas", body: "Full bleed. UI floats over it." },
  { Icon: TextIcon, title: "Less text", body: "Labels of 1 to 3 words. Numbers over sentences." },
  { Icon: PaletteIcon, title: "Color means something", body: "Gray map. Color for flags, status, AI." },
  { Icon: FileSearchIcon, title: "Show the evidence", body: "Every flag opens its sources." },
]

const SWATCHES = [
  { group: "Brand", items: ["primary", "signal", "info"] },
  { group: "Status", items: ["critical", "warning", "success"] },
  { group: "Tints", items: ["critical-tint", "warning-tint", "success-tint", "info-tint", "signal-tint"] },
  { group: "Neutral", items: ["background", "canvas", "muted", "border", "muted-foreground", "foreground"] },
]

const TYPE = [
  ["Manrope 600 / 20", "text-xl font-semibold", "Page title"],
  ["Manrope 600 / 18", "text-lg font-semibold tracking-tight", "Selected bridge"],
  ["Manrope 600 / 14", "text-sm font-semibold", "Panel title"],
  ["Manrope 400 / 14", "text-sm", "Body text"],
  ["Manrope 400 / 13", "text-[0.8125rem] text-muted-foreground", "Metadata"],
  ["Sans Code 400 / 13", "font-mono text-[0.8125rem]", "B160174WY · 0.88 · 42,492"],
]

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex min-w-0 scroll-mt-20 flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

function Panel({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 ${className}`}>
      {title ? <h3 className="text-sm font-semibold">{title}</h3> : null}
      {children}
    </div>
  )
}

export default function DesignPage() {
  return (
    <div className="min-h-svh bg-canvas">
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
          <Link href="/" className="flex items-center gap-2 text-sm font-bold">
            <WaypointsIcon className="size-4" aria-hidden="true" />
            Bridge Triage
          </Link>
          <h1 className="hidden text-sm text-muted-foreground sm:block">Design system</h1>
          <div className="ml-auto flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <a href={RULES_URL} target="_blank" rel="noreferrer">
                Rules
                <ExternalLinkIcon data-icon="inline-end" aria-hidden="true" />
              </a>
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-12 px-4 py-8">
        <Section id="screen" title="Main screen">
          <MapScreen />
        </Section>

        <Section id="principles" title="Principles">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map(({ Icon, title, body }) => (
              <Panel key={title}>
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Icon className="size-4" aria-hidden="true" />
                  {title}
                </p>
                <p className="text-[0.8125rem] text-muted-foreground">{body}</p>
              </Panel>
            ))}
          </div>
        </Section>

        <Section id="color" title="Color · Graphite + Signal">
          <Panel className="gap-5">
            {SWATCHES.map(({ group, items }) => (
              <div key={group} className="grid gap-2 sm:grid-cols-[96px_1fr] sm:items-center">
                <p className="text-xs text-muted-foreground">{group}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {items.map((t) => (
                    <div key={t} className="flex min-w-0 items-center gap-2">
                      <span className="size-8 shrink-0 rounded-md border" style={{ background: `var(--${t})` }} aria-hidden="true" />
                      <span className="truncate font-mono text-xs">{t}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Signal only on Storm mode and the landing page. Never on markers or status.</p>
          </Panel>
        </Section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-2">
          <Section id="type" title="Type">
            <Panel className="gap-0 py-2">
              {TYPE.map(([spec, cls, sample]) => (
                <div key={spec} className="flex items-baseline gap-4 border-t py-2.5 first:border-t-0">
                  <span className="w-36 shrink-0 font-mono text-xs text-muted-foreground">{spec}</span>
                  <span className={`truncate ${cls}`}>{sample}</span>
                </div>
              ))}
            </Panel>
          </Section>
          <Section id="surface" title="Spacing, radius, glass">
            <Panel>
              <div className="flex flex-wrap items-end gap-3">
                {[1, 1.5, 2, 3, 4, 5, 6, 8].map((n) => (
                  <div key={n} className="flex flex-col items-center gap-1.5">
                    <span className="w-4 rounded-sm bg-primary/80" style={{ height: `${n * 4}px` }} />
                    <span className="font-mono text-[0.6875rem] text-muted-foreground">{n}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3">
                {[["rounded-md", "controls"], ["rounded-xl", "popups"], ["rounded-2xl", "glass"]].map(([r, k]) => (
                  <div key={r} className={`grid h-16 w-24 place-items-center border bg-muted font-mono text-[0.6875rem] text-muted-foreground ${r}`}>
                    {k}
                  </div>
                ))}
                <div className="relative grid h-16 min-w-0 flex-1 basis-40 place-items-center overflow-hidden rounded-2xl bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_8px,var(--border)_8px,var(--border)_9px)]">
                  <span className="glass rounded-xl px-3 py-1.5 font-mono text-[0.6875rem] whitespace-nowrap">glass</span>
                </div>
              </div>
            </Panel>
          </Section>
        </div>

        <Section id="components" title="Components · stock shadcn">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            <Panel title="Button">
              <div className="flex flex-wrap gap-2">
                <Button>
                  <CheckIcon data-icon="inline-start" aria-hidden="true" />
                  Approve
                </Button>
                <Button variant="outline">
                  <XIcon data-icon="inline-start" aria-hidden="true" />
                  Reject
                </Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="ghost">Ghost</Button>
                <Button disabled>Disabled</Button>
              </div>
            </Panel>
            <Panel title="Input">
              <InputGroup>
                <InputGroupAddon>
                  <SearchIcon aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput placeholder="Filter bridges" aria-label="Filter bridges" />
                <InputGroupAddon align="inline-end">
                  <Kbd>/</Kbd>
                </InputGroupAddon>
              </InputGroup>
              <ToggleGroup type="single" size="sm" variant="outline" defaultValue="normal" aria-label="Example toggle">
                <ToggleGroupItem value="normal">Normal</ToggleGroupItem>
                <ToggleGroupItem value="storm">Storm</ToggleGroupItem>
              </ToggleGroup>
            </Panel>
            <Panel title="Badge">
              <div className="flex flex-wrap gap-1.5">
                <FlagBadge flag="critical" />
                <FlagBadge flag="watch" />
                <FlagBadge flag="cleared" />
                <Badge variant="info">Approved</Badge>
                <Badge variant="signal">Storm</Badge>
                <Badge variant="outline">Sample</Badge>
              </div>
              <div className="flex items-center gap-3">
                <BridgeId id="B160174WY" />
                <ConfidenceMeter value={0.78} label="Example" />
              </div>
            </Panel>
            <Panel title="Toast · AlertDialog">
              <div className="flex flex-wrap gap-2">
                <ToastDemo />
                <BulkApproveDemo />
              </div>
              <p className="text-xs text-muted-foreground">Approve acts at once with Undo. Dialogs only for bulk.</p>
            </Panel>
            <AISurface title="Agent finding">
              <p className="text-[0.8125rem] leading-relaxed">Lowest component rated 4 of 9 on a route carrying 42,492 vehicles a day.</p>
              <ConfidenceMeter value={0.88} label="Agent" />
            </AISurface>
            <AISurface title="Thinking" generating>
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-3/5" />
            </AISurface>
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden="true" />
              <AlertTitle>Inspection feed failed</AlertTitle>
              <AlertDescription>Retry from the queue.</AlertDescription>
            </Alert>
            <Empty className="border bg-card">
              <EmptyHeader>
                <EmptyTitle>No flags in view</EmptyTitle>
                <EmptyDescription>Zoom out or clear filters.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        </Section>
      </main>
    </div>
  )
}
