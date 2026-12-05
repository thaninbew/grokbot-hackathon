"use client"

import { ArrowUpIcon, FilterIcon, MessageCircleIcon, RotateCcwIcon, XIcon } from "lucide-react"
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react"

import { AIMark } from "@/components/app/ai"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { compile, validatePlan, type AskQuery, type Checked } from "@/lib/ask"
import type { BridgeView } from "@/lib/contract"
import { BDEPT_RE, nameOf } from "@/lib/ft"
import { cn, withBasePath } from "@/lib/utils"

// `filter` is set when the question also worked as a queue filter (LLM proposed, rules checked).
type Msg = { role: "user" | "assistant"; content: string; filter?: { sql: string; source: string; count: number } }

function linkify(text: string, onBridge: (bdept: string) => void, known: Set<string>): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(BDEPT_RE)) {
    const i = m.index ?? 0
    if (i > last) out.push(bold(text.slice(last, i), out.length))
    out.push(
      known.has(m[1]) ? (
        <Button key={`b${i}`} variant="link" className="h-auto p-0 font-mono text-[0.8125rem]" onClick={() => onBridge(m[1])}>
          {m[1]}
        </Button>
      ) : (
        <span key={`b${i}`} className="font-mono">{m[1]}</span>
      )
    )
    last = i + m[0].length
  }
  if (last < text.length) out.push(bold(text.slice(last), out.length))
  return out
}

function bold(text: string, key: number): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return (
    <Fragment key={`t${key}`}>
      {parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p))}
    </Fragment>
  )
}

function Answer({ text, onBridge, known }: { text: string; onBridge: (b: string) => void; known: Set<string> }) {
  const lines = text.split("\n")
  return (
    <div className="flex flex-col gap-1.5">
      {lines.map((l, i) => {
        if (!l.trim()) return null
        const bullet = /^\s*[-•*] /.test(l)
        const body = l.replace(/^\s*[-•*] /, "")
        return bullet ? (
          <p key={i} className="flex gap-2 pl-1">
            <span className="text-muted-foreground">•</span>
            <span>{linkify(body, onBridge, known)}</span>
          </p>
        ) : (
          <p key={i}>{linkify(body, onBridge, known)}</p>
        )
      })}
    </div>
  )
}

export function FtChat({
  bridges,
  selected,
  onSelect,
  open,
  onOpenChange,
  towns = [],
  filter = null,
  onFilter,
}: {
  bridges: BridgeView[]
  selected: BridgeView | undefined
  onSelect: (structureNumber: string) => void
  open: boolean
  onOpenChange: (o: boolean) => void
  towns?: readonly string[]
  filter?: AskQuery | null
  onFilter?: (q: AskQuery | null) => void
}) {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState("")
  const [busy, setBusy] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const byBdept = Object.fromEntries(bridges.map((v) => [v.bridge.bdept, v.bridge.structure_number]))
  const known = new Set(Object.keys(byBdept))

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [messages])

  const suggestions = selected
    ? [`What's wrong with ${selected.bridge.bdept}, in simple terms?`, "Why is this bridge labelled the way it is?", "What would you fix first here?"]
    : [
        "Which bridges need a call today?",
        "P0 or P1 bridges that are not in the state plan",
        "Which problems have waited the longest for a repair?",
        "Which closed or shored bridges have no inspection report here?",
      ]

  async function ask(q: string) {
    const question = q.trim()
    if (!question || busy) return
    const next: Msg[] = [...messages, { role: "user", content: question }]
    setMessages([...next, { role: "assistant", content: "" }])
    setInput("")
    setBusy(true)
    // Same question, second job: try it as a queue filter. Claude proposes a typed plan,
    // validatePlan() decides; only READY plans filter the queue and map.
    let attached: Msg["filter"] = undefined
    const filterJob = onFilter
      ? fetch(withBasePath("/api/ask"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ask: question }) })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { source: string; plan: unknown; checked: Checked } | null) => {
            if (!d) return
            const checked = validatePlan(d.plan, towns)
            if (checked.verdict !== "READY") return
            const q = compile(question, checked, d.source)
            onFilter(q)
            attached = { sql: q.sql, source: d.source, count: bridges.filter(q.match).length }
            setMessages((ms) => ms.map((m, i) => (i === ms.length - 1 && m.role === "assistant" ? { ...m, filter: attached } : m)))
          })
          .catch(() => undefined)
      : Promise.resolve()
    try {
      const res = await fetch(withBasePath("/api/chat"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next, selected: selected?.bridge.structure_number ?? null }),
      })
      if (!res.ok || !res.body) {
        const msg = await res.text().catch(() => "")
        setMessages([...next, { role: "assistant", content: msg || "The assistant is unavailable right now." }])
        return
      }
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let acc = ""
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        acc += dec.decode(value, { stream: true })
        setMessages([...next, { role: "assistant", content: acc, filter: attached }])
      }
    } catch {
      setMessages([...next, { role: "assistant", content: "Couldn't reach the assistant. Check the connection and try again." }])
    } finally {
      await filterJob
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <Button
        onClick={() => onOpenChange(true)}
        className="h-11 gap-2 rounded-full bg-foreground px-5 text-[0.9375rem] font-medium text-background shadow-xl ring-4 ring-background/80 hover:bg-foreground/85"
      >
        <MessageCircleIcon className="size-4" aria-hidden="true" /> Ask Hindsight
      </Button>
    )
  }

  return (
    <section aria-label="Ask Hindsight" className="flex border bg-background h-[min(34rem,calc(100svh-6rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl shadow-xl">
      <header className="flex items-center gap-2 border-b px-3 py-2.5">
        <AIMark />
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="text-sm font-semibold">Ask Hindsight</span>
          <span className="truncate text-[0.6875rem] text-muted-foreground">
            {selected ? `Looking at ${nameOf(selected)}` : "Ask about any bridge"}
          </span>
        </div>
        <div className="ml-auto flex items-center">
          {messages.length ? (
            <Button variant="ghost" size="icon-sm" aria-label="New chat" onClick={() => setMessages([])} disabled={busy}>
              <RotateCcwIcon aria-hidden="true" />
            </Button>
          ) : null}
          <Button variant="ghost" size="icon-sm" aria-label="Close chat" onClick={() => onOpenChange(false)}>
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {messages.length === 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">Ask a question in plain English. Answers come only from Hindsight&apos;s data.</p>
            {suggestions.map((s) => (
              <Button key={s} variant="outline" size="sm" className="h-auto justify-start py-1.5 text-left whitespace-normal" onClick={() => ask(s)}>
                {s}
              </Button>
            ))}
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((m, i) => (
              <li key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[90%] rounded-2xl px-3 py-2 text-[0.8125rem] leading-relaxed",
                    m.role === "user" ? "bg-foreground text-background" : "bg-background/80"
                  )}
                >
                  {m.role === "assistant" ? (
                    m.content ? (
                      <>
                        <Answer text={m.content} known={known} onBridge={(b) => byBdept[b] && onSelect(byBdept[b])} />
                        {m.filter ? (
                          <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-foreground/[0.05] px-2 py-1.5 text-[0.6875rem] text-muted-foreground">
                            <FilterIcon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              Showing {m.filter.count} bridges in the list: <span className="font-mono text-foreground">{m.filter.sql}</span>
                              <br />
                              {m.filter.source} proposed the filter · checked by rules
                            </span>
                            {filter?.sql === m.filter.sql && onFilter ? (
                              <Button variant="ghost" size="sm" className="h-auto px-1.5 py-0.5 text-[0.6875rem]" onClick={() => onFilter(null)}>
                                Clear
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <span className="flex gap-1 py-1" aria-label="Thinking">
                        <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" />
                        <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground [animation-delay:150ms]" />
                        <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground [animation-delay:300ms]" />
                      </span>
                    )
                  ) : (
                    m.content
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        className="border-t p-2"
        onSubmit={(e) => {
          e.preventDefault()
          ask(input)
        }}
      >
        <InputGroup className="bg-background/80">
          <InputGroupInput value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about a bridge…" aria-label="Your question" />
          <InputGroupAddon align="inline-end">
            <InputGroupButton type="submit" size="icon-xs" variant="default" disabled={busy || !input.trim()} aria-label="Send">
              <ArrowUpIcon aria-hidden="true" />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <p className="px-1 pt-1.5 text-[0.625rem] text-muted-foreground">AI answers by Claude Sonnet 5.5. Bridge numbers link to the bridge page.</p>
      </form>
    </section>
  )
}
