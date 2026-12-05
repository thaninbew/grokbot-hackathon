// Demo identities. No accounts or server: the signed-in user is fixed, and sample
// decisions by other reviewers are built from the dataset and labeled "Sample".
import type { Dataset } from "@/lib/contract"
import type { LogEntry } from "@/lib/ft"

export type Reviewer = { name: string; role: string; office: string }

export const CURRENT_USER: Reviewer = { name: "Thanin K.", role: "District Bridge Engineer", office: "MassDOT District 6" }

const SAMPLE_REVIEWERS: Record<string, Reviewer[]> = {
  "01": [
    { name: "M. Alvarez", role: "District Bridge Engineer", office: "MassDOT District 1" },
    { name: "S. O'Brien", role: "District Bridge Inspection Engineer", office: "MassDOT District 1" },
    { name: "E. Whitcomb", role: "Town Engineer", office: "Town of Ashfield" },
  ],
  "04": [
    { name: "D. Okafor", role: "District Bridge Engineer", office: "MassDOT District 4" },
    { name: "L. Rossi", role: "Assistant District Bridge Inspection Engineer", office: "MassDOT District 4" },
  ],
  "06": [
    { name: "R. Chen", role: "District Bridge Inspection Engineer", office: "MassDOT District 6" },
    { name: "P. Nguyen", role: "Assistant District Bridge Inspection Engineer", office: "MassDOT District 6" },
    { name: "K. Patel", role: "Area Bridge Inspection Engineer", office: "MassDOT Boston HQ" },
    { name: "J. Murphy", role: "DPW Director", office: "City of Boston" },
  ],
}

const FALLBACK: Reviewer[] = [{ name: "A. Haddad", role: "Bridge Inspection Engineer", office: "MassDOT Boston HQ" }]

const REJECT_REASONS = [
  "Duplicate of an open work order.",
  "Re-inspect before scoping; photos do not show the full extent.",
  "Hold until the spring construction season.",
  "Wrong crew; needs the district contractor.",
]

const HOUR = 3600_000
const DAY = 24 * HOUR

const DEMO_BRIDGES =new Set(["B-16-061", "A-13-001", "B-16-117"])

export function initials(name: string): string {
  return name
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()
}

export function reviewerLabel(e: Pick<LogEntry, "reviewer" | "role">): string {
  if (!e.reviewer) return "Engineer (this browser)"
  return e.role ? `${e.reviewer}, ${e.role}` : e.reviewer
}

/** Deterministic sample decisions on non-demo bridges, so the log shows a working team. */
export function sampleLog(data: Dataset): LogEntry[] {
  const base = Date.parse(data.summary.generated_at)
  const officeDay0 = Math.floor(base / DAY) * DAY + 13.5 * HOUR
  const drafts = (data.bridges ?? [])
    .filter((v) => !DEMO_BRIDGES.has(v.bridge.bdept))
    .flatMap((v) => (v.drafts ?? []).map((d) => ({ v, d })))
  const step = Math.max(1, Math.floor(drafts.length / 14))
  const out: LogEntry[] = []
  drafts
    .filter((_, i) => i % step === 0)
    .slice(0, 14)
    .forEach(({ v, d }, i) => {
      const pool = SAMPLE_REVIEWERS[v.bridge.district ?? ""] ?? FALLBACK
      const who = pool[i % pool.length]
      const rejected = i % 5 === 3
      out.push({
        at: new Date(officeDay0 - (4 - Math.floor(i / 3)) * DAY + (i % 3) * 2.6 * HOUR).toISOString(),
        draft_id: d.draft_id,
        bdept: v.bridge.bdept,
        title: d.title,
        action: rejected ? "REJECTED" : "APPROVED_NOT_SENT",
        body: d.body_markdown ?? "",
        written_by: d.created_by ?? "template",
        reviewer: who.name,
        role: who.role,
        edited: !rejected && i % 4 === 1,
        reason: rejected ? REJECT_REASONS[i % REJECT_REASONS.length] : undefined,
        sample: true,
      })
    })
  return out
}
