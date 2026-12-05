@AGENTS.md

# Follow-Through (Grok Bot Hackathon, Bridges track)

"Every inspection recommendation, tracked until it's fixed." This is a tool for a MassDOT district bridge engineer. It reads each bridge's newest inspection report and compares it with the previous report and the work orders. That shows what is new, what got worse, and what was recommended but never done. It adds funding (STIP), MassDOT bid prices and crew availability, then drafts the next steps and paperwork. An engineer approves every draft.

## Layout

- `followthrough/`: the Python pipeline. It uses only the standard library plus `pypdf` and `openpyxl`, and runs on Python 3.9 or newer. Calling Claude (`llm.py`) needs Python 3.10+ and `anthropic`.
  - `models.py`: **the data contract**. See `docs/CONTRACT.md`. Changes are additive only. After editing it, run `python -m followthrough.contract_export`.
  - `parse_report.py`: deterministic parser for the templated simulated PDFs. It uses no LLM.
  - `compare.py`: matches current findings with prior ones and checks the work orders in between.
  - `flags.py`: plain-language consistency flags, plus the NBI history lookup (`history_for_report`, which matches on NBI Item 90 as MMYY).
  - `integrations.py`: STIP funding match, bid-price ranges and the crew planner.
  - `drafts.py`: next steps, drafts and the `Attention` level.
  - `llm.py`: **the only way to call Claude**. See "Calling Claude" below.
  - `pipeline.py`: builds `data/processed/dataset.json` and copies it to `web/public/data/dataset.json`. It also copies the report PDFs to `web/public/reports/`.
- `config/rules.json`: reviewable rules that map findings to a work type, pay items and crew capability. Edit this file, not the code, to change a mapping.
- `web/`: the Next.js 16 + shadcn app, and the only UI. Read `web/AGENTS.md` and `web/DESIGN_RULES.md` before any UI work.
  - `/` is the landing page and `/design` is the design system (both from a teammate).
  - The Follow-Through screen is `/bridges` (`web/app/bridges/page.tsx` and `web/components/app/ft-*.tsx`).
  - Its data comes from `fetch("/data/dataset.json")`, typed by `web/lib/contract.ts`, which is generated.
- `data/raw/`: gitignored sparse clone of `Enlaye/Grokathon`. `data/external/stip/` holds the committed STIP workbook. `data/processed/` is gitignored.

## Commands

```bash
uv venv --python 3.12 && uv pip install "pypdf<7" openpyxl anthropic   # once; put your key in .env (see .env.example)
.venv/bin/python -m followthrough fetch                       # sparse-clone organizer data (~35 MB)
FT_TODAY=2026-12-05 .venv/bin/python -m followthrough build   # parse 90 reports -> dataset.json (+ web copy)
.venv/bin/python -m followthrough check                       # print the headline numbers
.venv/bin/python -m unittest discover tests -v                # contract + pipeline + llm tests
.venv/bin/python scripts/llm_smoke.py                         # one real Claude call (Haiku, low), prints seconds and cost
cd web && pnpm install && pnpm dev                            # http://localhost:3000/bridges
```

`FT_TODAY` pins the pipeline date, which crew start dates and winter rules depend on. The demo uses 2026-12-05.

## Facts the pipeline relies on (verified Dec 5)

- **Reports:** there are 61 current and 29 prior simulated PDFs, all parsed, and every table is complete. The 10 scanned PDFs have no text layer; each is a copy of a digital report.
- **Join key:** use the full structure number from the report header. If it is missing, fall back to the BR. DEPT. NO. plus the BIN.
- **NBI coordinates** are packed DDMMSSss. Use `nbi.nbi_coord`; longitude is negative.
- **NBI history:** a report's ratings show up in the NBI row whose `DATE_OF_INSPECT_090` matches the inspection month and year, often the following NBI year. Extraction check: 248 of 260 ratings match.
- **STIP:** this is Revision 10. Bridge numbers sit inside the project descriptions and are matched with the regex `[A-Z]-dd-ddd`. Of the 39 Poor bridges, 32 are not named in it.
- **Crews:** state crews cannot do structural steel, bearing replacement or scour work, which needs the district contractor. The winter rule (no deck concrete or joint work, Dec 1 to Mar 31) applies to state crews.

## Calling Claude

```python
from followthrough.llm import ask_claude, default_model
out = ask_claude(system=SYSTEM, user=finding_text, schema=SCHEMA)   # dict matching SCHEMA, or None
written_by = f"llm:{default_model()}" if out else "template"
```

- Always go through `followthrough/llm.py`; do not build another client. It uses the official `anthropic` SDK, structured JSON output, adaptive thinking and prompt caching on the system prompt.
- Key: `ANTHROPIC_API_KEY` from the environment or the repo-root `.env` (see `.env.example`). Never commit it or expose it to the browser (no `NEXT_PUBLIC_`). If the web app ever needs Claude, add a server-only route handler that calls the Python output or the API server-side.
- Models: Haiku 5.5 at `low` effort by default (bulk work, about $0.0005 and 3 to 5 s per call). Pass `model=JUDGMENT_MODEL` (Sonnet 5.5, about $0.007 per call) for judgment calls. Override with `LLM_MODEL` / `LLM_EFFORT`.
- Reruns are free: answers are cached in `data/cache/llm/` by a hash of model, effort, system, user and schema. Every call (model, effort, tokens, USD, seconds, outcome) is logged to `data/cache/llm/calls.jsonl`.
- `None` means no answer (no key, no SDK, API error, refusal, truncation). Show "not in the data"; never fill in a value the model did not return. Keep numbers from the pipeline, not the model.

## Demo bridges

- **B-16-061 (I-90 WB over Parsons St):** flange section loss and failed paint are repeated with no repair in between; the railing was repaired but is reported again; a new Critical "load path compromised" finding sits under a superstructure rated 5; no STIP project names the bridge.
- **A-13-001 (Ashfield):** a post-flood special report of July 2026 shows undermining up to 2 ft beneath the abutment (Critical, Immediate).
- **B-16-117 (Boston):** a special report says a pier is "not consistent with routine report rating", and its rating disagrees with the NBI.

## Conventions

- Make a conventional commit for every major feature (`feat(scope): ...`, `fix: ...`, `docs: ...`, `chore: ...`). Work on a branch and open a PR into `main`.
- Never invent data. Missing values are `None` and display as "not in the data". Every number in the UI has a source.
- Drafts are never sent. An approval means "Approved, not sent", and the approval log lives in browser localStorage, with a CSV export.

## Status / TODO (keep current)

- [x] Contract, fixture, pipeline: parse, compare, flags, funding, prices, crews, drafts and next steps.
- [x] Web `/bridges` screen: queue, map, detail tabs (Next / Findings / Plan / Drafts), draft sheet with Approve + Undo, approvals log with CSV export.
- Known: `pnpm check:contrast` fails on `main` too (`--info-fg` token missing in `globals.css`); `tsc` flags `LayoutProps` until `next build` generates route types.
- Later (see `PROMPT.md` section 13): prioritization model; "why was this overlooked" explanations; OCR of the scanned PDFs; the real town reports; statewide scale; storm overlay; LLM wording with a no-new-numbers guard.

## Web screen map (`/bridges`)

- `ft-screen.tsx`: loads `/data/dataset.json`, renders the map, the top bar (headline numbers + Log), the queue and the detail panel. Selection flies the map to the bridge.
- `ft-queue.tsx`: list in pipeline order (`sort_key`), filters All / Critical / Repeated / Other.
- `ft-detail.tsx`: Next (numbered steps with draft buttons), Findings (NBI rating chart + comparisons), Plan (STIP, prices, crews), Drafts.
- `ft-draft-sheet.tsx`: editable draft text, Copy, Approve. `lib/ft.ts` has labels, source links (PDFs open at `/reports/<file>#page=n`) and the localStorage approvals log.
- Status mapping: `POSSIBLE_CRITICAL` → red "Critical?", `WORSENED`/`NOT_DONE` → amber, `NEW` → neutral, `NONE` → green "Clear".
