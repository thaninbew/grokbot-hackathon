// Renders the small markdown dialect used by the pipeline's draft paperwork (followthrough/drafts.py):
// "# " title, "## " section, "> " callout, "- [ ] " checklist, "- " bullets, "1. " steps, "| a | b |" key/value
// tables, "*...*" footnote lines, **bold** / *italic* inline, and "____" as a fill-in blank.
import { SquareIcon } from "lucide-react"
import { Fragment, type ReactNode } from "react"

import { cn } from "@/lib/utils"

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|_{3,})/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    if (t.startsWith("**")) out.push(<strong key={k++} className="font-semibold">{t.slice(2, -2)}</strong>)
    else if (t.startsWith("_")) out.push(<span key={k++} className="mx-1 inline-block w-40 translate-y-1 border-b border-dashed border-muted-foreground/60" aria-label="blank" />)
    else out.push(<em key={k++} className="text-muted-foreground">{t.slice(1, -1)}</em>)
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

type Block =
  | { t: "h1" | "h2" | "p" | "note"; text: string }
  | { t: "quote" | "ul" | "ol" | "check"; items: string[] }
  | { t: "table"; rows: string[][] }

function parse(md: string): Block[] {
  const blocks: Block[] = []
  const lines = md.replace(/\r/g, "").split("\n")
  const push = (t: "quote" | "ul" | "ol" | "check", item: string) => {
    const prev = blocks[blocks.length - 1]
    if (prev && prev.t === t) prev.items.push(item)
    else blocks.push({ t, items: [item] })
  }
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (!line.trim()) continue
    if (line.startsWith("# ")) blocks.push({ t: "h1", text: line.slice(2) })
    else if (line.startsWith("## ")) blocks.push({ t: "h2", text: line.slice(3) })
    else if (line.startsWith("> ")) push("quote", line.slice(2))
    else if (line.startsWith("- [ ] ")) push("check", line.slice(6))
    else if (line.startsWith("- ")) push("ul", line.slice(2))
    else if (/^\d+\. /.test(line)) push("ol", line.replace(/^\d+\. /, ""))
    else if (line.startsWith("|")) {
      const cells = line.split("|").slice(1, -1).map((c) => c.trim())
      if (cells.every((c) => /^-*$/.test(c))) continue
      if (cells.every((c) => c === "")) continue
      const prev = blocks[blocks.length - 1]
      if (prev && prev.t === "table") prev.rows.push(cells)
      else blocks.push({ t: "table", rows: [cells] })
    } else if (/^\*[^*].*\*$/.test(line)) blocks.push({ t: "note", text: line.slice(1, -1) })
    else blocks.push({ t: "p", text: line })
  }
  return blocks
}

export function DocView({ markdown, className }: { markdown: string; className?: string }) {
  const blocks = parse(markdown)
  return (
    <div className={cn("flex flex-col gap-4 text-[0.9375rem] leading-7", className)}>
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h1":
            return <h2 key={i} className="text-2xl leading-tight font-semibold tracking-tight">{inline(b.text)}</h2>
          case "h2":
            return <h3 key={i} className="mt-2 border-b pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{inline(b.text)}</h3>
          case "p":
            return <p key={i}>{inline(b.text)}</p>
          case "note":
            return <p key={i} className="text-xs leading-5 text-muted-foreground">{inline(b.text)}</p>
          case "quote":
            return (
              <blockquote key={i} className="flex flex-col gap-1 rounded-lg border-l-4 border-warning bg-warning-tint/60 px-4 py-3 text-sm leading-6">
                {b.items.map((x, j) => <p key={j}>{inline(x)}</p>)}
              </blockquote>
            )
          case "ul":
            return (
              <ul key={i} className="flex list-disc flex-col gap-2 pl-5 marker:text-muted-foreground">
                {b.items.map((x, j) => <li key={j}>{inline(x)}</li>)}
              </ul>
            )
          case "ol":
            return (
              <ol key={i} className="flex flex-col gap-2">
                {b.items.map((x, j) => (
                  <li key={j} className="flex gap-3">
                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-xs font-semibold">{j + 1}</span>
                    <span>{inline(x)}</span>
                  </li>
                ))}
              </ol>
            )
          case "check":
            return (
              <ul key={i} className="flex flex-col gap-2">
                {b.items.map((x, j) => (
                  <li key={j} className="flex gap-2.5">
                    <SquareIcon className="mt-1.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span>{inline(x)}</span>
                  </li>
                ))}
              </ul>
            )
          case "table":
            return (
              <dl key={i} className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-2 rounded-lg bg-foreground/[0.03] p-4 text-sm leading-6">
                {b.rows.map((r, j) => (
                  <Fragment key={j}>
                    <dt className="text-muted-foreground">{inline(r[0] ?? "")}</dt>
                    <dd>{inline(r.slice(1).join(" "))}</dd>
                  </Fragment>
                ))}
              </dl>
            )
        }
      })}
    </div>
  )
}
