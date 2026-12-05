import Link from "next/link"
import { ArrowRightIcon, WaypointsIcon } from "lucide-react"

import { AISurface } from "@/components/app/ai"
import { ConfidenceMeter } from "@/components/app/confidence"
import { BridgeId, FlagBadge } from "@/components/app/flag"
import { HeroBackdrop } from "@/components/app/hero-backdrop"
import { Button } from "@/components/ui/button"

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/bridges", label: "Bridges" },
  { href: "/design#screen", label: "Map" },
  { href: "/design", label: "Design" },
]

function OpenMap({ size = "default" }: { size?: "default" | "lg" }) {
  return (
    <Button
      asChild
      className={`rounded-full bg-white pr-1 text-[#18181b] hover:bg-white/90 ${size === "lg" ? "h-11 gap-3 pl-5 text-[0.9375rem]" : "h-9 gap-2.5 pl-4"}`}
    >
      <Link href="/design#screen">
        Open map
        <span className={`grid place-items-center rounded-full bg-signal text-white ${size === "lg" ? "size-8" : "size-7"}`}>
          <ArrowRightIcon className="size-3.5" aria-hidden="true" />
        </span>
      </Link>
    </Button>
  )
}

export default function Landing() {
  return (
    <div className="relative isolate min-h-svh overflow-x-clip">
      <HeroBackdrop />
      <header className="mx-auto grid w-full max-w-6xl grid-cols-[1fr_auto] items-center gap-3 px-4 py-5 md:grid-cols-[1fr_auto_1fr]">
        <Link href="/" className="flex items-center gap-2 font-bold text-white">
          <WaypointsIcon className="size-5" aria-hidden="true" />
          Bridge Triage
        </Link>
        <nav aria-label="Main" className="hidden gap-0.5 rounded-full border border-white/18 bg-white/10 p-1 backdrop-blur-md md:flex">
          {NAV.map((n, i) => (
            <Link
              key={n.label}
              href={n.href}
              aria-current={i === 0 ? "page" : undefined}
              className="rounded-full px-3.5 py-1.5 text-[0.8125rem] font-medium text-white/80 transition-colors duration-150 hover:bg-white/10 hover:text-white aria-[current=page]:bg-white aria-[current=page]:text-[#18181b]"
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="justify-self-end">
          <OpenMap />
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col items-center px-4">
        <section className="flex max-w-3xl flex-col items-center pt-14 text-center md:pt-20">
          <p className="mb-4 flex items-center gap-2 text-xs font-semibold text-white/75">
            <span className="size-1.5 rounded-full bg-signal shadow-[0_0_10px_var(--signal)]" />
            Eyebrow placeholder
          </p>
          <h1 className="text-[clamp(2rem,5.4vw,3.75rem)] leading-[1.06] font-semibold tracking-[-0.03em] text-balance text-white [text-shadow:0_2px_24px_rgb(0_0_0/0.45)]">
            Headline placeholder, two lines at most
          </h1>
          <p className="mt-4 max-w-xl text-base text-white/80">One or two lines of lede go here once the pitch is set.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-2.5">
            <OpenMap size="lg" />
            <Button asChild variant="ghost" className="h-11 rounded-full border border-white/28 bg-white/8 px-5 text-[0.9375rem] text-white backdrop-blur-sm hover:bg-white/16 hover:text-white">
              <Link href="/design">See the design</Link>
            </Button>
          </div>
        </section>

        <section aria-label="Product preview" className="mt-16 mb-16 grid w-full max-w-5xl items-start gap-5 md:mt-24 md:grid-cols-[1fr_minmax(0,400px)_1fr]">
          <div className="hidden flex-col gap-3 rounded-xl border bg-card p-4 shadow-[0_18px_40px_-18px_rgb(24_24_27/0.22)] md:mt-12 md:flex">
            <div className="flex items-center gap-2">
              <FlagBadge flag="critical" />
              <BridgeId id="B160174WY" className="text-xs text-muted-foreground" />
            </div>
            <p className="text-sm font-semibold">US 1 NB / Low Deck</p>
            <ConfidenceMeter value={0.88} label="Agent" />
          </div>
          <AISurface title="Agent finding" className="shadow-[0_18px_40px_-18px_rgb(24_24_27/0.22)]">
            <p className="text-sm leading-relaxed">Product card placeholder. Real UI goes here once the screen is built.</p>
          </AISurface>
          <div className="hidden flex-col gap-2 rounded-xl border bg-card p-4 shadow-[0_18px_40px_-18px_rgb(24_24_27/0.22)] md:mt-12 md:flex">
            <p className="text-xs text-muted-foreground">Evidence</p>
            {[["Condition ratings", "4/9"], ["Daily traffic", "42k"]].map(([k, v]) => (
              <div key={k} className="flex justify-between text-[0.8125rem]">
                {k}
                <span className="font-mono">{v}</span>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
