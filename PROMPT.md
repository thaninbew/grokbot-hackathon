# Build prompt: Follow-Through (v1)

> Paste this file into the repo as `PROMPT.md`, open your coding agent in the repo root, and say:
> "Read PROMPT.md and do Milestone 0, then stop."

You are a coding agent building a hackathon prototype in the repository `grokbot-hackathon` (GitHub: `thaninbew/grokbot-hackathon`). It is a team repo, and teammates push to it during the day. Today is Saturday, December 5, 2026. Hacking stops at **3:00 PM ET**, and features freeze at **2:30 PM**, so scope matters more than polish.

---

## Already in the repo (read first)

- `followthrough/models.py` is the **shared data contract**, and `docs/CONTRACT.md` explains it. Use these objects and do not redefine them. Changes must be additive (new fields with defaults, or the `extra` dict). After any change, bump `CONTRACT_VERSION` and run `python -m followthrough.contract_export`.
- `followthrough/nbi.py` has the coordinate and structure-number helpers.
- `data/fixtures/B-16-061.json` is a complete example `Dataset` that the dashboard can be built against now. `scripts/build_fixture_b16061.py` regenerates it.
- `tests/test_contract.py` checks the contract. Run `python -m unittest discover tests -v`.
- Milestone 0 therefore skips writing the data model and the fixture. Section 6 below describes the same model in words; if the two ever disagree, the code wins.

## 0. How to work with me

1. Do one milestone at a time, then stop and report four things: what you built, how to run it, which checks you ran with their output, and anything you are unsure about. Wait for my "go" before the next milestone.
2. Each milestone has a time box (section 12). If you will miss it, stop and tell me what to cut. Do not quietly overrun.
3. **Commits.** Make one conventional commit per major feature, using the message suggested in the milestone table. Examples are `feat(parser): ...`, `feat(dashboard): ...`, `fix: ...`, `docs: ...` and `chore: ...`. Before each push, run `git pull --rebase origin main`. Push after each milestone. Never force-push. If a rebase conflicts, stop and ask me.
4. Ask me before any of these: installing anything system-wide, creating an API key or cloud resource, calling a paid API for the first time, deploying, or deleting files that you did not create.
5. **Never invent data.** A value you cannot find is `null` and shows as "not in the data". Never invent quantities, prices, dates, ratings, crew names or project IDs.
6. Only say that something works after you have run it. Paste the command and the key lines of its output.
7. Keep a short `DECISIONS.md` that logs any choice you make that this prompt does not cover.
8. Keep everything cross-platform. The main laptop is a Mac with `uv` installed, and its system Python is 3.9, which is too old. Use `uv` to create a Python 3.12 environment, and ask me before uv downloads Python.

## 1. What we are building

**Follow-Through: "Every inspection recommendation, tracked until it's fixed."**

This is a tool for a MassDOT district bridge engineer. It reads the newest inspection report for each bridge and compares it with the previous report and the maintenance work orders. That shows what is new, what got worse, and what was recommended before but never done. For each problem, it checks whether a funded project already names the bridge, what the fix would roughly cost at MassDOT's own bid prices, and which crew could do it and when. It then writes plain-language next steps, plus draft paperwork that an engineer approves, edits or rejects.

**v1 does not do the following.** Each item is listed in `TODO.md`.
- No smart ranking or prioritization model. The v1 sort is a simple, labeled placeholder (section 9.6).
- No "why was this overlooked" explanations.
- No storm or flood overlay.
- No statewide scale test.
- No parsing of the real town reports, which use different formats.
- No login.
- No sending of anything. Drafts are only ever drafts.

## 2. Decisions already made (do not reopen)

- **Track:** Bridges. The owner is MassDOT and the user is the district bridge engineer.
- **Stack:** Python 3.12 and Streamlit, with all data work in pandas. No separate frontend framework.
- **Parsing:** the simulated reports are templated PDFs, so they are parsed **deterministically**, without an LLM. The LLM is used only for plain-language wording and, as a stretch goal, for reading scanned pages. The app must run fully without an API key by falling back to templates.
- **Human in the loop:** every draft has Approve, Edit and Reject buttons, the reviewer's name, and a reason box. Every action is appended to an audit log, which can be exported as a CSV.
- **Sources:** every finding shows its source file and page. Every number in the UI has a source label.
- **Honesty:** the inspection findings, work orders and crews are SIMULATED. The bridges, ratings history, bid prices and STIP are REAL. The UI shows a REAL or SIMULATED badge on every panel.
- **Critical findings:** the tool never classifies a finding as critical on its own authority. It flags a "possible critical finding" and an engineer confirms it.
- **Data placement:** the raw organizer data is downloaded by a script into a gitignored folder and is never committed. The STIP file can be committed, because it is public and small (about 700 KB).

## 3. Tech stack

- `uv` for the environment. Main packages: `streamlit`, `pandas`, `pdfplumber` (with `pypdf` as fallback), `openpyxl`, `pyyaml`, `rapidfuzz`, `python-dotenv` and `openai`. The `openai` client is used against the xAI API.
- Optional packages: `pypdfium2` to render PDF pages to images for "show the page" and for OCR, and `python-docx` to download drafts as Word files.
- **LLM:** the xAI Grok API, which is OpenAI-compatible, at `https://api.x.ai/v1`. Without a key it returns HTTP 401, so the endpoint is confirmed live. Read `XAI_API_KEY` and `GROK_MODEL` from `.env`, and ask me for both. List the available models with `GET /v1/models`. Use temperature 0. Cache every response to `data/cache/llm/<hash>.json` so the demo works even on bad Wi-Fi.
- You may swap a library if you log the reason in `DECISIONS.md`.

## 4. Repository layout

```
grokbot-hackathon/
  PROMPT.md  README.md  TODO.md  DECISIONS.md  DEMO.md
  pyproject.toml  .env.example  .gitignore
  app/
    Home.py                      # Streamlit entry: bridge list (dashboard)
    pages/1_Bridge_detail.py
    pages/2_Approvals_log.py
    pages/3_Data_and_checks.py
  followthrough/
    fetch.py        # downloads organizer data + STIP
    load.py         # loads CSVs/xlsx into pandas, joins
    parse_report.py # deterministic PDF parser -> Report, Finding
    compare.py      # prior vs current + work orders -> statuses
    funding.py      # STIP matching
    pricing.py      # unit-cost ranges
    crews.py        # crew match + earliest start
    drafts.py       # work order + notices (templates; optional LLM wording)
    flags.py        # mismatch / consistency flags
    llm.py          # xAI client, caching, "no new numbers" guard
    models.py       # dataclasses below
  config/
    rules.yaml      # deficiency -> work type, pay items, crew skill (reviewable)
  data/
    raw/            # gitignored: organizer data (sparse checkout)
    external/stip/  # STIP xlsx + SOURCES.csv (committed)
    processed/      # gitignored: parsed JSON, comparison tables
    app/approvals.csv  # gitignored audit log
    fixtures/       # small hand-made JSON for B-16-061 (committed)
  tests/
```

## 5. Data sources, with verified facts and quirks

Confirm each of these on a few records before relying on it. Report the counts in your milestone summary.

### 5.1 Organizer data (`Enlaye/Grokathon`, folder `data/bridges/`)

Fetch it with a sparse, shallow clone into `data/raw/grokathon`. Include all `data/bridges/*.csv`, `docs/SIMULATED_*`, `docs/PUBLIC_bid_tabulations`, `docs/PUBLIC_inspection_reports` and `rules/`. Skip `docs/PUBLIC_town_assessments`, which is a 40 MB file you do not need.

| File | Rows/count | Notes |
|---|---|---|
| `DERIVED_bridges.csv` | 200 bridges | 123 NBI fields + `TOWN`, `CLUSTER`. Condition mix 50 G / 111 F / 39 P. `HIGHWAY_DISTRICT_002` 01 = District 1 (Western MA), 06 = District 6 (Greater Boston). `HIGHWAY_SYSTEM_104` = 1 means NHS. |
| `DERIVED_rating_history.csv` | 4,814 | Join on `CURRENT_STRUCTURE_NUMBER_008` (not `STRUCTURE_NUMBER_008`). `NBI_YEAR` per row. |
| `SIMULATED_work_orders.csv` | 3,043 | Columns `WORK_ORDER_ID, STRUCTURE_NUMBER_008, BDEPT, TOWN, DATE_OPENED, WORK_TYPE, CATEGORY, CREW, EST_HOURS, STATUS, DATE_CLOSED, ACTUAL_HOURS`. STATUS is one of Closed, Scheduled, "Deferred - winter" or Open. CATEGORY is one of Routine, Repair, Preventive or Emergency. WORK_TYPE is a short controlled list, for example "Spot-paint corroded steel", "Reseal deck joint", "Repair guardrail / bridge railing after collision", "Emergency shoring / temporary repair" and "Clean deck drains and scuppers". |
| `SIMULATED_crews_calendar.csv` | 7 crews | `CREW, DISTRICT, CREW_SIZE, HOURS_PER_WEEK_AVAILABLE, CAN_DO, CANNOT_DO, WINTER_RESTRICTION, BOOKED_THROUGH`. State crews cannot do structural steel repair, bearing replacement or scour countermeasures; those need the `D6-CONTRACTOR` or `D1-CONTRACTOR` rows. Winter rule for state crews: no deck concrete or joint work from Dec 1 to Mar 31, which is **active today**. `BOOKED_THROUGH` dates are 2027-01-15 (D6 crews), 2026-12-20 (D1 crews) and 2027-02-28 (contractors). |
| `DERIVED_unit_costs.csv` | 553 pay items | From three real 2026 MassDOT contracts (Revere, Bernardston, Deerfield). Price fields are `office_estimate_unit`, `low_bid_unit` and `avg_other_bids_unit`. Lump-sum (`LS`) items are project-specific; never use them as unit prices. Useful items include 107.97 STRUCTURAL STEEL REPAIRS (LB), 960.904 MISCELLANEOUS STEEL REPAIRS (LB), 620.13 GUARDRAIL TL-3 (FT) and 451 HMA FOR PATCHING (TON). |
| `docs/SIMULATED_inspection_reports/` | 61 PDFs | The current reports. |
| `docs/SIMULATED_inspection_reports_prior/` | 29 PDFs | The previous-cycle reports for 29 of the bridges. |
| `docs/SIMULATED_scanned/` | 10 PDFs | **Image-only, with no text layer** (pdftotext returns about 5 characters). These are scanned copies of 10 of the digital reports, with the same base name plus `_SCANNED`. That makes the digital versions an answer key for testing OCR. |

**Report file names** follow the pattern `{BDEPT}_{BIN}_{Town}_{routine|special}_{YYYY-MM-DD}.pdf`, for example `B-16-061_4RM_Boston_routine_2024-03-20.pdf`. Some bridges have both a routine and a later special report in the same cycle. Treat the newest report as current and older ones as history.

**Report template.** Every page is watermarked "SYNTHETIC - NOT A REAL INSPECTION".
- **Page 1 header:** `BR. DEPT. NO.` (for example B-16-061), `B.I.N.` (4RM), city or town, `8 - STRUCTURE NO.` (B160614RMDOTNBI), inspection date (format `MAR 20, 2024`), district, facility carried, feature intersected, year built, owner, ADT, percent trucks, detour, Item 41 status and Item 113 scour code.
- **Page 1, CONDITION RATINGS:** items 58 Deck, 59 Superstructure, 60 Substructure, 61 Channel and 62 Culvert. Each has a rating of 0 to 9 or "N" and a word such as SATISFACTORY.
- **Page 1, DEFICIENCY SUMMARY table:** `# | COMPONENT / ELEMENT | DESCRIPTION | QTY | SEVERITY | URGENCY`. Severity is Minor, Moderate, Severe or Critical. Urgency is Immediate (act now, notify the District Bridge Engineer), ASAP (within weeks), Prioritize (next maintenance cycle) or Schedule (routine maintenance).
- **Page 2:** REMARKS and RECOMMENDATIONS, with lines such as "ASAP: address beams/girders - ...".
- **Pages 3 and 4:** photo log and sketches. They contain text only; there are no images.

**Parsing quirks.**
- Simple text extraction puts each table cell on its own line, and long descriptions wrap onto a second line. Use `pdfplumber` table extraction or layout-preserving text, then check that the number of parsed deficiencies equals the highest `#` in the table.
- Join reports to bridges on the full structure number from the header. The suffix varies (DOTNBI, DOT634, MBTNBI, MDCNBI, MPANBI, MUNNBI). If the full number fails, fall back to the first 9 characters, which are the BR. DEPT. NO. digits plus the BIN.

**NBI coordinates** are packed, not decimal. `LAT_016` "42212817" means 42° 21' 28.17". `LONG_017` "071092850" means 71° 09' 28.50" and must be **negative** (west). Convert both before mapping.

### 5.2 STIP (real, external)

- File: MassDOT FFY 2026-2030 STIP Investments Report (Highway), Revision 10, as of Aug 3, 2026. URL: `https://www.mass.gov/doc/ffy-2026-2030-stip-investments-report-highway-as-of-832026/download`. It is an `.xlsx` file even though the URL has no extension. Save it as `data/external/stip/stip_investments_ffy2026-2030_rev10.xlsx`, and record the URL and download date in `data/external/SOURCES.csv`. A copy is also on my laptop at `~/OneDrive - Harvard University/Grok Bot Hackathon Boston 2026/research/raw/stip_investments_ffy2026-2030.xlsx`.
- The workbook has one sheet per year (2026 to 2030). Row 3 is the header: `Year, MassDOT Project ID, MPO, Municipality, MassDOT Project Description, District, Funding Source, Adjusted TFPC, Total Programmed Funds, Federal Funds, Non-Federal Funds, ...`. Section and subtotal rows are mixed in with the projects; skip any row whose Year is not a 4-digit year.
- Bridge numbers appear inside the description text. Match them with the regex `\b[A-Z]-\d{2}-\d{3}\b`. One description can list several bridges, for example "H-03-002=I-01-006".
- **Expected result** (from my check this morning): 148 distinct bridge numbers in the STIP. Of the 39 Poor bridges in our 200, 7 are named and 32 are not. Recompute this and report any difference rather than forcing the number.
- **"Possibly related" rule:** when no exact match exists, flag STIP projects in the same municipality that mention the same route (I-93, I-90, US 1 and so on). Show them as "Check: related project", never as "funded". Example: the STIP funds deck preservation on I-93 bridges B-16-259 and B-16-260 in Boston, which may or may not cover a neighbouring I-93 bridge.

### 5.3 Rules for critical findings (real)

**Federal rule, 23 CFR 650.313(q):** https://www.ecfr.gov/current/title-23/section-650.313
- Critical findings include, at minimum, findings that warrant any of these:
  - (A) full or partial closure;
  - (B) a fracture-critical member (NSTM) rated 3 or less;
  - (C) a deck, superstructure, substructure or culvert rated 2 or less;
  - (D) a channel or scour condition rated 2 or less;
  - (E) immediate load restriction or immediate repair, including shoring, for the bridge to stay open.
- **24-hour FHWA notice:** for NHS bridges, FHWA must be told within 24 hours of discovering findings of type (A) or (B).
- **Monthly status report:** for every critical finding, a written status report is due monthly until it is resolved. It contains: Owner; NBI Structure Number; date of finding; description and photos; completed, temporary or planned corrective actions; status (Active or Completed); estimated completion date if active; and completion date if completed.

**MassDOT Bridge Inspection Handbook, Chapter 4** (in the repo at `rules/PUBLIC_massdot_inspection_handbook/bih_chapter4.pdf`):
- **Sections 4.5.8 and 4.7:** a Critical-Structural (C-S) deficiency affects structural integrity because an element has failed or is about to fail. A Critical-Hazard (C-H) deficiency is a danger to the public but does not affect structural integrity. Both must be coded Immediate, and the inspector immediately notifies the District Bridge Inspection Engineer (DBIE).
- **The notification chain:** the Team Leader tells the DBIE. The DBIE tells the District Bridge Engineer and the Area Engineer, who tells the Bridge Inspection Engineer, who tells the State Bridge Engineer and FHWA.
- **Paperwork:** the DBIE prepares a "Critical Deficiency Activity Log / Critical Deficiency Verification Form" (Attachment 4-13). Follow-ups use the "Follow-Up Critical Deficiency Notification Form" (Attachments 4-15 to 4-18) no later than one month after the report, and are repeated while the deficiency is still uncorrected.

## 6. Data model (`followthrough/models.py`)

Use dataclasses that serialize to JSON in `data/processed/`. Every record keeps `source_file`, `source_page` and `source_label` (REAL, SIMULATED or DERIVED).

- `Bridge`: `structure_number, bdept, bin, town, facility, feature, district, owner, nhs: bool, adt, year_built, condition (G/F/P), ratings {deck, super, sub, channel, culvert}, lat, lon, cluster`
- `Report`: `report_id, structure_number, bdept, inspection_type, inspection_date, ratings {58..62}, team_leader_role_only, source_file, pages`. Store roles only, never people's names. The names in the reports are fictional anyway, but there is no reason to display them.
- `Finding`: `finding_id, report_id, item_no, component, element, description, qty, qty_unit, severity, urgency, recommendation_text, source_page`
- `Comparison` (one per current finding or resolved prior finding): `status` (one of `NEW`, `REPEATED_NOT_DONE`, `REPEATED_WORK_LOGGED`, `WORSENED`, `RESOLVED`, `NO_PRIOR_REPORT`), `prior_finding_id`, `change_notes` (for example "quantity 5 EA to 7 EA", "severity Moderate to Severe"), `matched_work_orders` (a list of IDs with dates and status)
- `FundingMatch`: `match_type` (`NAMED`, `POSSIBLY_RELATED` or `NONE`), `project_id, year, description, funding_source, total_programmed_funds`
- `PriceEstimate`: `pay_items` (a list of item numbers and descriptions), `unit, unit_price_low, unit_price_high, qty_used, total_low, total_high, basis_note`. The totals are `null` when the units cannot be converted.
- `CrewMatch`: `work_type, crew, contractor_needed: bool, earliest_start, blockers` (a list such as "winter rule until Mar 31", "booked through 2027-01-15"), `est_hours_median, est_hours_n`
- `Flag`: `code, plain_text, evidence`
- `Draft`: `draft_id, kind` (`WORK_ORDER`, `CRITICAL_DEFICIENCY_LOG`, `FHWA_STATUS_REPORT` or `FOLLOW_UP_NOTICE`), `fields, body_markdown, status` (`DRAFT`, `APPROVED_NOT_SENT` or `REJECTED`), `created_by` (`template` or `llm:<model>`)
- `ApprovalLogEntry`: `timestamp, reviewer_name, draft_id, bridge, action, note, draft_hash`

**Flag codes for v1:**
- `RATING_FINDING_MISMATCH`: a Severe or Critical finding sits in a component whose rating in the same report is 5 or higher.
- `CRITICAL_NOT_IMMEDIATE`: the severity is Critical but the urgency is not Immediate. The handbook says C-S and C-H deficiencies need Immediate.
- `INSPECTOR_NOTED_INCONSISTENCY`: the text contains "not consistent with" a rating.
- `WORK_DONE_PROBLEM_PERSISTS`: a matching work order was closed between the two inspections, but the finding reappears.
- `EXTRACTED_RATING_DIFFERS_FROM_NBI`: the report's rating differs from the NBI rating history for that year.

## 7. Pipeline (CLI)

`uv run python -m followthrough <command>`:

- `fetch`: sparse-clone the organizer data and download the STIP. Never re-download if the files are already present.
- `parse`: parse all reports into `data/processed/reports.json` and `findings.json`. It must parse 61 current and 29 prior reports. It skips the scanned ones and lists them as "needs OCR".
- `compare`: build the comparisons, funding, price, crew and flag tables for each bridge, written to `data/processed/bridges_view.json`.
- `check`: print the counts, the parse completeness, and the extraction check, which is the agreement between the report ratings and the NBI rating history for the report's year. Print it as "X of Y ratings match".
- `all`: run fetch, parse, compare and check in order.

## 8. Rules as data (`config/rules.yaml`)

Keep the mappings in YAML so an engineer can read and correct them. Each mapping has an `id` and a `note`. Start with these:

- **Deficiency keyword to WORK_TYPE.** "section loss", "perforated" or "load path" maps to `Structural steel repair (contract)`. "paint", "corrosion" or "rust" maps to `Spot-paint corroded steel`. "railing" or "guardrail" maps to `Repair guardrail / bridge railing after collision`. "joint" maps to `Reseal deck joint`. "pothole", "spall" or "deck patch" maps to `Patch potholes on bridge deck`. "crack" with "deck" maps to `Seal deck cracks`. "drain" or "scupper" maps to `Clean deck drains and scuppers`. "bearing" maps to `Clean and lubricate bearings`, or `Bearing replacement (contract)` when the text says replace or failed. "scour" or "undermin" maps to `Scour countermeasures (contract)`. "debris" maps to `Remove debris at piers / upstream face`.
- **WORK_TYPE to pay items.** Structural steel maps to 107.97 and 960.904. Railing maps to 620.13. Patching maps to 451. If nothing matches, return "no comparable pay item in the dataset".
- **Unit conversions.** LF equals FT, and SF divided by 9 gives SY. Anything else gives a unit price only, with no total.
- **WORK_TYPE to required capability,** checked against `CAN_DO` and `CANNOT_DO` text, plus the winter rule for any work touching the deck or a joint.

## 9. Logic details

### 9.1 Finding matching (`compare.py`)

Compare findings within one bridge, from the prior report to the current one. A pair matches when the component and element are equal and the `rapidfuzz.token_set_ratio` of the descriptions is at least 85. Log the threshold in `DECISIONS.md`.

- `WORSENED`: the pair matches, and the severity rose, the urgency rose, the quantity grew by more than 10 percent, or that component's rating dropped.
- `REPEATED_*`: the pair matches and nothing worsened.
- `NEW`: there is no match in the prior report.
- `RESOLVED`: a prior finding has no current match.
- For bridges with no prior report, use `NO_PRIOR_REPORT` and still show the rating history trend.

### 9.2 Work-order check

For each repeated or worsened finding, look for work orders on the same bridge that were opened between the two inspection dates and whose WORK_TYPE maps to the finding.
- If none exist, the status is `REPEATED_NOT_DONE`, shown as "Recommended before, no work order found".
- If one was closed, the status is `REPEATED_WORK_LOGGED`, and the `WORK_DONE_PROBLEM_PERSISTS` flag is set.
- If one exists with status "Deferred - winter", show "Deferred for winter".

### 9.3 Price

For each pay item, take the minimum and maximum of all three price fields across the contracts. Show the result as "about $A to $B per LB (MassDOT 2026 bids, items 107.97, 960.904)". Show a total only when the finding's quantity unit converts to the pay item's unit. Always label it "planning-level, not an estimate".

### 9.4 Crew and earliest start

- Find the district from `HIGHWAY_DISTRICT_002`.
- Pick the state crews whose `CAN_DO` covers the work and whose `CANNOT_DO` does not exclude it. If no state crew qualifies, use the district contractor.
- Earliest start is the latest of: today, the day after `BOOKED_THROUGH`, and April 1 if the winter rule applies.
- Estimated hours are the median `ACTUAL_HOURS` of past work orders with the same WORK_TYPE. Show "n = N" beside it.
- Let the user override "today" in the sidebar for demo purposes.

### 9.5 Next steps in plain language

Give each bridge at most three numbered actions, and start each one with a verb. Each action has a one-line reason that links to its evidence (report page, work order ID or STIP row), and a button that opens the matching draft.

Writing rules:
- Aim for an 8th-grade reading level and short sentences.
- Explain every code in words, for example "superstructure rated 5 (Fair)".
- Never use a number that is not in the facts passed in.

The template version is the default. The LLM version may only rephrase the template output from a JSON list of facts. A guard in `llm.py` rejects any LLM output that contains a number not present in the facts, and falls back to the template.

### 9.6 Placeholder sort (not prioritization)

Sort the bridge list by the most serious status present: a possible critical finding first, then `WORSENED`, then `REPEATED_NOT_DONE`, then `NEW`. Break ties with the highest inspector urgency, then ADT. Show this note above the list: "Sorted by the inspector's own urgency codes. Smarter ranking is coming (see TODO)."

## 10. Dashboard (Streamlit)

The goal is that a judge understands the screen in 10 seconds. Use plain words, show status with an icon plus a word plus a colour (never colour alone), and keep it to one primary action per screen.

### Home: "Follow-Through"

- **Header:** "Follow-Through", with the tagline "Every inspection recommendation, tracked until it's fixed.", and a data badge that reads: "Real bridges, ratings, bid prices and STIP. Simulated findings, work orders and crews."
- **KPI strip (5 tiles):**
  - Reports read
  - Recommended before, not done
  - Worse since last inspection
  - Possible critical findings awaiting sign-off
  - Poor bridges with no funded project, shown as "32 of 39" if confirmed
- **Bridge table**, one row per bridge with a current report. Columns:
  - Bridge: the BDEPT number, the road, and the town
  - Last inspected
  - Status chips with counts: "Possible critical", "Worse", "Not done", "New", "Resolved"
  - Funded?: Yes (named in STIP), Check (related project) or No
  - Next step: the first action, in one line
- Clicking a row opens Bridge detail. Add filters for district, status and funded.
- A small map in a tab, with dots coloured by most serious status.

### Bridge detail

The page runs top to bottom as a story.
1. **Facts card:** road, crossing, town, year built, vehicles per day, NHS yes or no, condition in words, each with a source label.
2. **What changed since the last inspection:** two columns, previous report and this report, with matched findings side by side and status chips. Each finding has a "Show page" button that renders that PDF page.
3. **Was it done?** Matching work orders for repeated findings, or "no work order found".
4. **Flags**, in plain words. For example: "The report rates the superstructure 5 (Fair) but lists a Critical finding in it. Check the rating."
5. **Funding, cost and who can do it:** the STIP match or "No project in the 2026-2030 STIP names this bridge", the price range with pay items, and the crew or contractor with the earliest start and blockers.
6. **Next steps:** up to three, each with a "Draft paperwork" button.
7. **Drafts panel:** the selected draft is shown, editable in a text area, with Approve, Edit or Reject, the reviewer's name, and a note. Approved drafts read "Approved, not sent". Downloads are available as Markdown, and as .docx if time allows.

### Approvals log

A table of every action, with an "Export CSV" button.

### Data and checks

Show:
- the sources and their labels;
- record counts against the expected counts;
- parse completeness;
- the extraction check ("X of Y ratings match the NBI history");
- the STIP match counts;
- scanned reports still waiting for OCR.

## 11. Paperwork drafts (`drafts.py`)

Every draft starts with the line: "DRAFT prepared by Follow-Through for engineer review. Not sent. AI-assisted: yes/no (model)."

1. **Work order draft.** The fields mirror `SIMULATED_work_orders.csv`, so it fits the existing system. The ID is `DRAFT-<n>`. Include the structure number, BDEPT, town, today's date, WORK_TYPE from the controlled list, the category, the crew or "contract required", estimated hours (median, with n), and the status "Draft, awaiting approval". Add a plain description, the source finding, and the report page. Also allow export as one CSV row in the same column order.
2. **Critical Deficiency Activity Log (draft).** Use this for possible critical findings, meaning Severity Critical, Urgency Immediate, or the text "load path compromised". It follows the handbook process in section 4.7. It covers: bridge identifiers, owner, date of finding, the deficiency and its location (with page), a C-S or C-H dropdown that the engineer fills in, recommended immediate actions, and the notification chain as a checklist with blank times. Add this footer: "Use the official Attachment 4-13 form for submission."
3. **FHWA monthly status report (draft).** It uses exactly the eight fields required by 23 CFR 650.313(q)(2)(ii). If the bridge is on the NHS, add a banner: "If this finding warrants closure, or involves a fracture-critical member rated 3 or less, FHWA must be notified within 24 hours (650.313(q)(2)(i)). Engineer to confirm."
4. **Follow-up notice (draft).** Use this when a prior report had a Critical, Immediate or ASAP finding that still appears in the current one. It follows handbook section 4.7.3.

## 12. Milestones

| # | Time box | Build | Done when | Commit |
|---|---|---|---|---|
| 0 | 20 min | Scaffold with uv and the layout; `.gitignore` (data/raw, data/processed, data/cache, .env, approvals.csv, .venv); `fetch`; `TODO.md` copied from section 13; `.env.example`; a hand-made fixture `data/fixtures/B-16-061.json` that follows the data model, so a teammate can build the UI in parallel | `fetch` prints the counts: 200 bridges, 3,043 work orders, 7 crews, 553 pay items, 61 / 29 / 10 PDFs, and the STIP sheets 2026 to 2030 | `chore: scaffold project, data fetch and data contract` |
| 1 | 40 min | `parse_report.py` and `parse` | 61 + 29 reports parsed; deficiency counts match each table's highest `#`; the extraction check runs; tests on B-16-061 (2022 and 2024) pass | `feat(parser): extract ratings and deficiencies from inspection reports` |
| 2 | 35 min | `compare.py`, the work-order check and `flags.py` | B-16-061 shows the expected statuses (section 14); counts by status are printed | `feat(compare): compare current vs prior reports and work orders` |
| 3 | 30 min | `funding.py`, `pricing.py`, `crews.py` and `rules.yaml` | The STIP counts are recomputed; every repeated or new finding has a price or "no comparable pay item" and a crew or contractor with its earliest start | `feat(integrations): add STIP funding, unit prices and crew matching` |
| 4 | 45 min | Streamlit Home, Bridge detail and Data and checks | `uv run streamlit run app/Home.py` works; the B-16-061 story reads top to bottom | `feat(dashboard): add bridge list, bridge detail and data checks` |
| 5 | 30 min | `drafts.py`, the next steps, Approvals log, and LLM wording with the guard and cache (template fallback) | All four drafts render for B-16-061; Approve writes to the log; the CSV exports | `feat(paperwork): draft work orders and critical-finding notices with approval log` |
| 6 | 10 min | `DEMO.md` (click-by-click, 60-second and 3-minute versions), README update, final push | A teammate can run the demo from DEMO.md alone | `docs: add demo script and update README` |
| S | only if ahead | Stretch: OCR of the scanned PDFs with Grok vision (render the page to PNG and ask for the same JSON schema), checked against the digital twins | Prints field agreement for the 10 scanned/digital pairs | `feat(ocr): read scanned reports with Grok vision` |

## 13. `TODO.md` (write this down in Milestone 0; do not build it in v1)

1. **Prioritization across hundreds of reports.** Rank findings and bridges by risk, meaning likelihood times consequence. Inputs: urgency, worsening rate, repeat count, ADT, detour length, NHS, scour, nearby storms and funding gap. Use transparent weights and show how the ranking changes when weights change. Replace the placeholder sort.
2. **"Why was this overlooked?" in plain language.** For each item, give a short story built from facts. Examples: recommended in N reports since a given year; no work order; the state crew cannot do steel work; no contract vehicle; winter restriction; not in the STIP. Every clause links to its evidence.
3. OCR for scanned reports, if the stretch goal was not finished.
4. Parse the real town reports (Ashfield 2025, Pittsfield, Plymouth), which use different formats. Use LLM-assisted extraction with a human check.
5. A statewide scale test on all 5,311 Massachusetts NBI records in `stretch/`.
6. A storm and flood overlay from NOAA storm events, plus post-flood special inspection prompts.
7. Recheck the risk-based inspection interval after each new report (23 CFR 650.311).
8. Show each NHS bridge's share of the poor deck area that keeps Massachusetts above the federal 10 percent line. Note that STIP funding code NHPP-PEN marks penalty-funded projects.
9. Bundle nearby similar repairs into one contract.
10. Integrate with MassDOT's bridge management system, and add role-based access and single sign-on.
11. Notifications by email or Teams, still behind human approval.

## 14. Demo bridge: B-16-061 (check every detail in code before using it)

This is I-90 westbound over Parsons Street in Boston. It carries 66,035 vehicles a day, is on the NHS, is in District 6, and is rated Fair, with NBI ratings 6/5/6.

**What I saw when reading the files by hand:**
- **2022 report (Apr 20, 2022):**
  - railing posts loose (Schedule);
  - section loss on the bottom flanges near the bearings, 5 EA (Prioritize);
  - failed paint with active corrosion at the fascia beams, 27 LF (Prioritize).
- **2024 report (Mar 20, 2024):** the same three findings, plus a new Critical one, urgency ASAP: "Fascia beam 1: 100% section loss of bottom flange over 3 ft near south bearing; web perforated. Load path compromised." The superstructure is still rated 5.
- **Work orders between the two dates:** potholes, graffiti, drains, a sweep, an emergency shoring order (2022-12-30) and a railing repair (2023-10-20). There is no spot-painting or steel repair.
- **Expected v1 output:**
  - flange and paint findings: `REPEATED_NOT_DONE`;
  - railing: `REPEATED_WORK_LOGGED`, with the `WORK_DONE_PROBLEM_PERSISTS` flag;
  - fascia beam: `NEW`, with the flags `RATING_FINDING_MISMATCH` and `CRITICAL_NOT_IMMEDIATE`, and drafts for the Critical Deficiency Activity Log and the FHWA status report;
  - steel repair needs a contractor;
  - no STIP project names this bridge.
- **Scanned copy:** a scanned version of the 2024 report exists, which makes it a good OCR demo.

If your output disagrees with any of this, trust the code, tell me, and we will fix the story.

## 15. Do not

- Do not invent data, quantities, prices, dates, ratings, project IDs or crew availability.
- Do not present simulated findings as real conditions of real bridges.
- Do not send, email or submit anything, or call a draft "submitted".
- Do not build the prioritization model or the "why overlooked" explanations in v1.
- Do not add login, a database server, Docker or deployment unless I ask.
- Do not commit `.env`, API keys, `data/raw`, `data/processed`, `data/cache` or the approvals log.
- Do not edit the organizer's files; treat them as read-only inputs.
- Do not force-push or rewrite history. Do not reformat files you did not change.
- Do not let the LLM produce numbers or legal conclusions. It only rephrases facts we computed.
