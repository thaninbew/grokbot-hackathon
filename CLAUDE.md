@AGENTS.md

# Hindsight (Grok Bot Hackathon, Bridges track)

The product is called **Hindsight**; the Python package keeps its original name, `followthrough`.

"Every inspection recommendation, tracked until it's fixed." This is a tool for a MassDOT district bridge engineer. It reads each bridge's newest inspection report and compares it with the previous report and the work orders. That shows what is new, what got worse, and what was recommended but never done. It adds funding (STIP), MassDOT bid prices and crew availability, then drafts the next steps and paperwork. An engineer approves every draft.

## Layout

- `followthrough/`: the Python pipeline. It uses only the standard library plus `pypdf` and `openpyxl`, and runs on Python 3.9 or newer. Calling Claude (`llm.py`) needs Python 3.10+ and `anthropic`.
  - `models.py`: **the data contract**. See `docs/CONTRACT.md`. Changes are additive only. After editing it, run `python -m followthrough.contract_export`.
  - `parse_report.py`: deterministic parser for the templated simulated PDFs. It uses no LLM.
  - `compare.py`: matches current findings with prior ones and checks the work orders in between.
  - `flags.py`: plain-language consistency flags, plus the NBI history lookup (`history_for_report`, which matches on NBI Item 90 as MMYY).
  - `integrations.py`: STIP funding match, bid-price ranges and the crew planner.
  - `drafts.py`: next steps, drafts and the `Attention` level.
  - `plain.py`: general-audience layer in `BridgeView.extra.plain`: friendly name, stats, summary, problems with history, steps, plan and funding. Wording comes from `config/plain_language.json`. `history_for()` gives each problem its first-report date, waiting time, matching repairs (between the two inspections, or after the latest one) and a timeline. Repair records run from Dec 2021 to Nov 2026.
  - `photos.py`: satellite photo per bridge (Esri World Imagery export), saved to `web/public/photos/<BDEPT>_<BIN>.jpg` and committed.
  - `names.py`: everyday names from OpenStreetMap. One Overpass request (mail.ru mirror first) collects the bridge ways within 60 m of each bridge into the committed file `data/external/osm/bridge_names.json`. `plain.known_as()` keeps only names of the road the bridge itself carries (matched on route ref or shared words). `display_name()` leads with a structure name (Tobin Bridge, Bowker Overpass) or adds "Mass Pike" to I-90.
  - `llm.py`: **the only way to call Claude**. See "Calling Claude" below.
  - `pipeline.py`: builds `data/processed/dataset.json` and copies it to `web/public/data/dataset.json`. It also copies the report PDFs to `web/public/reports/`.
- `config/rules.json`: reviewable rules that map findings to a work type, pay items and crew capability. Edit this file, not the code, to change a mapping.
- `config/plain_language.json`: inspector wording → everyday words ("problem" + "why"), plus a plain name for each repair. The first match wins, so put specific phrases first.
- `README.md`: the plain-language explanation of the workflow for judges and teammates. Keep it in sync when the comparison logic changes.
- `web/`: the Next.js 16 + shadcn app, and the only UI. Read `web/AGENTS.md` and `web/DESIGN_RULES.md` before any UI work.
  - `/` is the landing page and `/design` is the design system (both from a teammate).
  - The Hindsight screen is `/bridges` (`web/app/bridges/page.tsx` and `web/components/app/ft-*.tsx`). Brand assets: `web/public/hindsight.svg` and `web/app/icon.svg`.
  - The chat endpoint is `web/app/api/chat/route.ts`. It runs on `claude-sonnet-5-5` with `output_config.effort: "low"` and needs `CLAUDE_API_KEY` in `web/.env.local` (gitignored; template in `web/.env.example`). Do not add `export const runtime`: it breaks under `cacheComponents`.
  - Its data comes from `fetch("/data/dataset.json")`, typed by `web/lib/contract.ts`, which is generated.
- `data/raw/`: gitignored sparse clone of `Enlaye/Grokathon`. `data/external/stip/` holds the committed STIP workbook. `data/processed/` is gitignored.

## Commands

```bash
uv venv --python 3.12 && uv pip install "pypdf<7" openpyxl anthropic   # once; put your key in .env (see .env.example)
.venv/bin/python -m followthrough fetch                       # organizer data (~35 MB), STIP, photos
.venv/bin/python -m followthrough photos                      # (re)fetch missing bridge photos only
FT_TODAY=2026-12-05 .venv/bin/python -m followthrough build   # parse 90 reports -> dataset.json (+ web copy)
.venv/bin/python -m followthrough check                       # print the headline numbers
.venv/bin/python -m followthrough spans                       # OSM bridge spans for the 3D map (reads data/external/osm/)
.venv/bin/python -m unittest discover tests -v                # contract + pipeline + llm tests
.venv/bin/python scripts/llm_smoke.py                         # one real Claude call (Haiku, low), prints seconds and cost
cd web && pnpm install && pnpm dev                            # http://localhost:3000/bridges (chat needs a key in web/.env.local)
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

- [x] Priority model: `followthrough/priority.py` writes `extra.priority` (tier P0-P3, score, route, why) on each bridge and finding; queue order = tier, then score. Rules in words: `skills/bridge-priority/SKILL.md`. Tests: `tests/test_priority.py`. Add it to an existing build without re-parsing: `FT_TODAY=2026-12-05 .venv/bin/python -m followthrough.priority`.
- [x] Ask the queue (`/bridges`, under the search box): `web/components/app/ft-ask.tsx` + `web/app/api/ask/route.ts` + `web/lib/ask.ts`. Claude proposes a typed filter plan; `validatePlan()` decides (READY / NEEDS_DETAIL / BLOCKED); only READY plans filter. After an answer: KPI tiles and an analyst note (`web/lib/analysis.ts` computes the facts; `web/app/api/analyze/route.ts` lets Claude reword them and rejects any text with a number not in the facts, template fallback). Tier chip on queue rows and a why line in the detail header (`TierChip` in `ft-bits.tsx`). Uses the same server-side key as the chat route.
- [x] Contract, fixture, pipeline: parse, compare, flags, funding, prices, crews, drafts and next steps.
- [x] 3D map on `/bridges` (`web/components/app/city-map.tsx`): deck.gl columns colored by attention on the MapLibre map, 2D/3D switch, rotate and center buttons; selecting a bridge highlights its OSM span (`bridge_spans.json`, 41 of 60). A span is drawn only when an OSM vehicle bridge way within 30 m matches the route or street name (ramps must match OSM `*_link` ways), water or rail named in FEATURE_INTERSECTED is found under it, and no other bridge claims the same way; it is trimmed to NBI item 49 length. Every other bridge keeps its dot.
- [x] Web `/bridges` screen, v1: queue, map, detail tabs, draft sheet with Approve + Undo, approvals log with CSV export.
- [x] v2 (`feat/simpler-ui`): text panel on the left (queue → detail with Back), map on the right, plain-language summary, satellite photos, contract 0.2.0 (`URGENCY_SEVERITY_MISMATCH`).
- [x] v4 (`feat/fullscreen-detail`): full-screen bridge page with a map card, "What needs fixing" first, named approvals, everyday bridge names (OSM), team wording rules (Not in STIP = funding unconfirmed; contract work = district contract or competitive bid).
- [x] v3 (`feat/hindsight`): Hindsight name and logo, compact queue rail plus a slide-out detail panel, follow-through history per problem, document-style drafts, the Ask Hindsight chat, and the "How labels work" popover.
- Known: `pnpm check:contrast` fails on `main` too (`--info-fg` token missing in `globals.css`); `tsc` flags `LayoutProps` until `next build` generates route types.
- Later (see `PROMPT.md` section 13): prioritization model; "why was this overlooked" explanations; OCR of the scanned PDFs; the real town reports; statewide scale; storm overlay; LLM wording with a no-new-numbers guard.

## Web screen map (`/bridges`)

- Layout (desktop):
  - The queue (360 px) sits on the left; the map is a fixed element filling the rest.
  - Clicking a bridge keeps the queue as a 232 px rail (`compact` mode, cross-fades in) and slides the bridge page in from the right over the rest of the screen (380 ms, ease-out; it slides out on close before unmounting).
  - The map never animates its size: per-frame `map.resize()` was what made it choppy. Instead it fades out, `MapFollow` resizes it once and `jumpTo`s the bridge, and it fades back in as a card over `#ft-map-slot` (measured on the page's `animationend`). Picking another bridge from the rail, with the layout unchanged, uses `flyTo`.
  - The page's right column (map slot, photo, facts, report button) only shows from 1280 px. It is sticky and capped at the screen height; everything under the map scrolls inside it.
  - The chat button sits fixed at the bottom right, solid dark so it stands out on white.
- Layout (phones): the map is on top and the queue below; the bridge page is full-screen without a map.
- `ft-screen.tsx`: data loading, search (word-based; `FILLER` words ignored; `NICKNAMES` plus `plain.search_terms`), map modes (`full` / `card` / `hidden` / `inline`), the bridge-page header (AI Audit link, Decisions log, signed-in avatar) and `decide()` for approve/reject.
- `ft-queue.tsx`: figures, search, filters and **How labels work** (from `ft-brand.tsx`). Compact mode exists but is unused now.
- `ft-detail.tsx` (full page, two columns), in reading order:
  1. name, official NBI name, "Also known as", facts;
  2. the urgent alert;
  3. four stats, including **no follow-through since**;
  4. the summary;
  5. **What needs fixing**, then **What to do next** (this order matches the demo script);
  6. **The plan**;
  7. the accordion **How Hindsight decided (for engineers)**.

  The right column holds the map slot, the photo, quick facts (latest and previous inspection, owner, funding) and the report button.
- Decisions carry a person. The signed-in reviewer is `CURRENT_USER` in `lib/reviewers.ts` (a stand-in for real sign-in); `sampleLog()` adds labelled sample decisions by other reviewers. Each log entry stores `reviewer`, `role`, `edited` and `reason`, which show in the toast ("Approved by …"), the draft buttons ("Critical log approved by …"), the draft's "Reviewed by" stamp, the Decisions sheet and the CSV. `latestDecisions()` gives the standing decision per draft.
- `ft-draft-sheet.tsx` + `ft-doc.tsx`: drafts render as a document. `ft-doc.tsx` parses the markdown dialect written by `drafts.py` (`#`, `##`, `>`, `- [ ]`, `- `, `1. `, `| k | v |`, `*note*`, `____` blanks). Edit/Preview toggle, Copy, Approve.
- `ft-chat.tsx`: streaming chat. Bridge numbers in answers become links that open that bridge.
- Attention labels: `POSSIBLE_CRITICAL` → red "Urgent"; `WORSENED` → amber "Getting worse"; `NOT_DONE` → amber "Not fixed"; `NEW` → neutral "To schedule"; `NONE` → green "Minor only". Per-problem tags also include "Check the report" (Minor/Moderate but Immediate) and "Repair logged since" (a repair logged after the latest inspection).
- Copy rule for this screen (overrides the "no helper paragraphs" design rule at the user's request): plain sentences for a general audience; jargon only inside the engineers accordion.
- Workspace: the OneDrive copy of this repo got sync-conflicted between machines. Work from `~/Code/grokbot-hackathon`, outside OneDrive.
