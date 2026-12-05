@AGENTS.md

# Follow-Through (Grok Bot Hackathon, Bridges track)

"Every inspection recommendation, tracked until it's fixed." This is a tool for a MassDOT district bridge engineer. It reads each bridge's newest inspection report and compares it with the previous report and the work orders. That shows what is new, what got worse, and what was recommended but never done. It adds funding (STIP), MassDOT bid prices and crew availability, then drafts the next steps and paperwork. An engineer approves every draft.

## Layout

- `followthrough/`: the Python pipeline. It uses only the standard library plus `pypdf` and `openpyxl`, and runs on Python 3.9 or newer.
  - `models.py`: **the data contract**. See `docs/CONTRACT.md`. Changes are additive only. After editing it, run `python -m followthrough.contract_export`.
  - `parse_report.py`: deterministic parser for the templated simulated PDFs. It uses no LLM.
  - `compare.py`: matches current findings with prior ones and checks the work orders in between.
  - `flags.py`: plain-language consistency flags, plus the NBI history lookup (`history_for_report`, which matches on NBI Item 90 as MMYY).
  - `integrations.py`: STIP funding match, bid-price ranges and the crew planner.
  - `drafts.py`: next steps, drafts and the `Attention` level.
  - `plain.py`: general-audience layer in `BridgeView.extra.plain` (friendly name, summary, problems, steps, plan, funding). Wording comes from `config/plain_language.json`.
  - `photos.py`: satellite photo per bridge (Esri World Imagery export), saved to `web/public/photos/<BDEPT>_<BIN>.jpg` and committed.
  - `pipeline.py`: builds `data/processed/dataset.json` and copies it to `web/public/data/dataset.json`. It also copies the report PDFs to `web/public/reports/`.
- `config/rules.json`: reviewable rules that map findings to a work type, pay items and crew capability. Edit this file, not the code, to change a mapping.
- `config/plain_language.json`: inspector wording → everyday words ("problem" + "why"), plus a plain name for each repair. The first match wins, so put specific phrases first.
- `README.md`: the plain-language explanation of the workflow for judges and teammates. Keep it in sync when the comparison logic changes.
- `web/`: the Next.js 16 + shadcn app, and the only UI. Read `web/AGENTS.md` and `web/DESIGN_RULES.md` before any UI work.
  - `/` is the landing page and `/design` is the design system (both from a teammate).
  - The Follow-Through screen is `/bridges` (`web/app/bridges/page.tsx` and `web/components/app/ft-*.tsx`).
  - Its data comes from `fetch("/data/dataset.json")`, typed by `web/lib/contract.ts`, which is generated.
- `data/raw/`: gitignored sparse clone of `Enlaye/Grokathon`. `data/external/stip/` holds the committed STIP workbook. `data/processed/` is gitignored.

## Commands

```bash
uv venv --python 3.9 && uv pip install pypdf openpyxl        # once
.venv/bin/python -m followthrough fetch                       # organizer data (~35 MB), STIP, photos
.venv/bin/python -m followthrough photos                      # (re)fetch missing bridge photos only
FT_TODAY=2026-12-05 .venv/bin/python -m followthrough build   # parse 90 reports -> dataset.json (+ web copy)
.venv/bin/python -m followthrough check                       # print the headline numbers
.venv/bin/python -m unittest discover tests -v                # contract + pipeline tests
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
- [x] Web `/bridges` screen, v1: queue, map, detail tabs, draft sheet with Approve + Undo, approvals log with CSV export.
- [x] v2 (`feat/simpler-ui`): text panel on the left (queue → detail with Back), map on the right, plain-language summary, satellite photos, contract 0.2.0 (`URGENCY_SEVERITY_MISMATCH`).
- Known: `pnpm check:contrast` fails on `main` too (`--info-fg` token missing in `globals.css`); `tsc` flags `LayoutProps` until `next build` generates route types.
- Later (see `PROMPT.md` section 13): prioritization model; "why was this overlooked" explanations; OCR of the scanned PDFs; the real town reports; statewide scale; storm overlay; LLM wording with a no-new-numbers guard.

## Web screen map (`/bridges`)

- Layout: a left text panel (440–480 px, solid background) and the map filling the right side. On phones the map sits on top (h-56) and the panel below. The only glass panel is the map legend.
- `ft-screen.tsx`: loads `/data/dataset.json`. The left panel shows `FtQueue` until a bridge is picked, then `FtDetail` (its "All bridges" button returns). Picking flies the map to the bridge, and marker tooltips show the name plus the headline.
- `ft-queue.tsx`: title, three figures (urgent / unfixed / poor and unfunded), search, filters All / Urgent / Not fixed / Other, and rows with a photo thumbnail, friendly name, town, headline and badge.
- `ft-detail.tsx`, in reading order:
  1. photo, name, facts;
  2. a red "Needs attention today" alert when urgent;
  3. the summary sentences;
  4. **What to do next** (numbered steps with draft buttons);
  5. **What needs fixing** (plain problems; minor items in an accordion);
  6. **The plan** (repair, who, earliest start, cost; total; funding);
  7. an accordion **Details for engineers** (rating chart, raw comparisons, all drafts).
- `ft-draft-sheet.tsx`: editable draft text, Copy, Approve. `lib/ft.ts` has labels, friendly source names, the `Plain` types and the localStorage approvals log.
- Attention labels: `POSSIBLE_CRITICAL` → red "Urgent"; `WORSENED` → amber "Getting worse"; `NOT_DONE` → amber "Not fixed"; `NEW` → neutral "To schedule"; `NONE` → green "Minor only".
- Copy rule for this screen (overrides the "no helper paragraphs" design rule at the user's request): plain sentences for a general audience; jargon only inside "Details for engineers".
