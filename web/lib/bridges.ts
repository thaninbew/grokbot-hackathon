import { BRIDGES, type BridgeRecord } from "@/lib/bridges-data"

export type Flag = "critical" | "watch" | "cleared"
export type Mode = "normal" | "storm"

export type Bridge = BridgeRecord & { flag: Flag; score: number; stormScore: number }

export function flagOf(lowest: number): Flag {
  if (lowest <= 4) return "critical"
  if (lowest === 5) return "watch"
  return "cleared"
}

function baseScore(b: BridgeRecord): number {
  const condition = (9 - b.lowest) / 9
  const traffic = Math.min(b.adt / 100000, 1)
  return Math.round((condition * 0.75 + traffic * 0.25) * 100) / 100
}

function stormScore(b: BridgeRecord): number {
  const exposure = (b.overWater ? 0.3 : 0) + (b.scourCritical ? 0.2 : 0)
  return Math.min(Math.round((baseScore(b) * 0.7 + exposure) * 100) / 100, 0.99)
}

export const ALL_BRIDGES: readonly Bridge[] = BRIDGES.map((b) => ({
  ...b,
  flag: flagOf(b.lowest),
  score: baseScore(b),
  stormScore: stormScore(b),
}))

export function scoreFor(b: Bridge, mode: Mode): number {
  return mode === "storm" ? b.stormScore : b.score
}

export function ranked(mode: Mode, filter: Flag | "all"): Bridge[] {
  return ALL_BRIDGES.filter((b) => filter === "all" || b.flag === filter).toSorted(
    (a, b) => scoreFor(b, mode) - scoreFor(a, mode)
  )
}

export function bin(id: string): string {
  return id.slice(0, 9)
}
