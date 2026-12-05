# Hindsight: Grok Bot Hackathon, Bridges track

**Every inspection recommendation, tracked until it's fixed.**

Built for the [Grok Bot Hackathon: Massachusetts Infrastructure](https://github.com/Enlaye/Grokathon) (Dec 5, 2026).

Every bridge in Massachusetts is inspected at least every two years. Each inspection report lists problems, such as rusting beams, cracked concrete or torn joint seals, and says how soon each one should be fixed. The trouble is what happens next. Reports pile up as PDFs, repairs are tracked somewhere else, and nobody lines the two up. The same problem can be written down in 2022, written down again in 2024, and still not be fixed.

Hindsight does that lining-up automatically. For each bridge it answers three questions in plain language:

1. **What needs fixing?** The problems in the newest report, and which of them are old, getting worse, or urgent.
2. **What should happen next?** Who to call, which crew or contractor can do the repair and when, and roughly what it costs.
3. **Is there money for it?** Whether the state's 5-year funding plan already includes the bridge.

It also drafts the paperwork (work orders, critical-finding notices and federal status reports). An engineer reviews and approves every draft; nothing is ever sent automatically. An **Ask Hindsight** chat answers plain-English questions about the bridges.

---

## How the workflow works

```
inspection PDFs ──► 1. read ──► 2. compare with last report ──► 3. check work orders
                                                                     │
  plain-language screen ◄── 6. draft paperwork ◄── 5. reword ◄── 4. add crew, cost, funding
```

### Step 1: Read the reports

Each bridge has a current inspection report and, for many, the previous one. The program opens each PDF and copies out the bridge number, the inspection date, the condition ratings (0 to 9) and the table of problems. Each problem row includes what was found, how much (for example "27 LF"), how serious it is (Minor to Critical) and how soon to act (Schedule to Immediate).

All the reports follow the same layout, so a simple text reader can pull each field out exactly, the way you would copy cells out of a form. It reads all 90 reports completely.

As a sanity check, it compares the ratings it read against the federal bridge database. They match 248 out of 260 times. The 12 mismatches are shown to engineers, because they may point to a data-entry error.

Ten of the PDFs are scans (pictures of pages with no text). The reader cannot read those, so it uses their digital copies instead.

### Step 2: Compare with the previous report

This is the heart of the tool. For every problem in the new report, the program looks for the same problem in the old report. Two problems count as "the same" when both of these are true:

- **They are on the same part of the bridge.** The report names the part, for example "Superstructure → Beams/girders". The parts must match exactly.
- **They are described in nearly the same words.** The program scores how much of the wording overlaps, from 0% to 100%, using Python's built-in `difflib` text comparison. The score must be at least 85%.

*Example (bridge B-16-061, I-90 over Parsons St):* the 2022 report says "Section loss on bottom flanges near bearings" and so does the 2024 report. Same part, 100% overlap, so it is the same problem, and it is still there two years later.

Each problem then gets one label:

| Label | Meaning |
|---|---|
| **New** | Not in the previous report. |
| **Getting worse** | In both reports, but the severity or urgency went up, the size grew by more than 10%, or that part's rating dropped. |
| **Not fixed since 20XX** | In both reports, unchanged, and no repair was logged in between. |
| **Repaired, but back** | In both reports, and a repair *was* logged in between, yet the problem is still reported. |
| **Resolved** | In the old report but gone from the new one. |

### Step 3: Check the repair records

The program looks through the work-order log (records run from December 2021 to November 2026) for repairs made between the two inspection dates, and also since. A rules file, [`config/rules.json`](config/rules.json), says which kind of repair fixes which kind of problem. For example, "paint failed, steel rusting" is fixed by "Spot-paint corroded steel", and "railing posts loose" by "Repair guardrail / bridge railing". Matching on the repair type is what lets it tell "not fixed" apart from "repaired, but back".

For each problem it then records:

- **when it was first reported** (the earlier report's date if the problem was already there);
- **whether any matching repair was logged since**, including repairs logged *after* the latest inspection (shown as "Repair logged since", because the next inspection still has to confirm it worked);
- **how long it has been waiting**, from first report to today.

For the bridge as a whole, the earliest first-report date among old problems that still have no repair becomes the headline **"No follow-through since"** year. On I-90 over Parsons St (B-16-061) that is April 2022: two problems from that inspection were still there in March 2024, and no repair of that kind has been logged in the 4 years 7 months since.

### Step 4: Add who, when, how much, and funding

For each repair still needed:

- **Who and when.** The crew calendar says which crews can do which jobs, when each crew is booked until, and the winter rule (no deck concrete or joint work from December to March). State crews cannot do structural steel, bearing or scour work, so those go to a hired contractor. The program picks the crew that can start soonest.
- **How much.** Prices come from MassDOT's real 2026 bid results for the same pay item (the range spans the engineer's estimate, the winning bid and the average of the other bids). Where the units line up, it multiplies by the quantity in the report (596 ft of railing at about $38 to $43 per ft, for example). Otherwise it says "needs a quote". These are rough planning ranges, not estimates.
- **Funding.** The program searches the state's real 5-year funding plan (the STIP) for the bridge's number. Only 7 of the 39 bridges in Poor condition are named in it.

### Names people actually use

The federal records describe bridges in abbreviations ("I 90 WB over HWY PARSONS ST"). Hindsight spells them out ("I-90 westbound over Parsons St"). It also looks up the names of the mapped bridge or road at each location in OpenStreetMap, so bridges appear as **Tobin Bridge**, **Bowker Overpass** or **Mass Pike (I-90) westbound over Parsons St**. Search uses all of these names, so typing "pike bridge" or "tobin" finds the right bridge. The names are saved in `data/external/osm/bridge_names.json` (© OpenStreetMap contributors, ODbL).

### Step 5: Reword everything in plain language

Inspector wording is precise but hard for most people to follow ("Spalled bridge seat; bearing area reduced"). A translation table, [`config/plain_language.json`](config/plain_language.json), turns each kind of finding into everyday words ("Concrete has broken off where the beams rest on the end wall") and says why it matters. The original wording is always one hover away.

### Step 6: Draft the paperwork

From templates, the program fills in:

- a work order for each kind of repair;
- for possibly critical problems, a critical-deficiency log and the federal status report that 23 CFR 650.313(q) requires;
- a follow-up notice when a serious problem from the last report is still there.

An engineer opens a draft, can edit it, and presses **Approve** or **Reject** (with a reason). Every decision records who made it, their role, when, and whether the text was edited, marked "not sent". That record shows on the draft's "Reviewed by" stamp, on the bridge page ("Critical log approved by Thanin K.") and in the Decisions log, which can be exported as a CSV for the audit trail. The signed-in reviewer is a fixed demo identity standing in for a real sign-in.

### How labels and order are decided

Each bridge shows the most serious label among its problems. Bridges are listed in this order, and ties go to the bridge carrying more traffic.

| Bridge label | When a bridge gets it |
|---|---|
| **Urgent** (red) | At least one problem is *possibly critical*: the inspector rated it **Critical**, used alarm words such as "load path compromised", "voids forming", "rusted through" or "undermining up to", or asked for **Immediate** action. One exception: a problem marked Minor or Moderate but Immediate is flagged **Check the report** instead, because the two codes contradict each other (one bridge had graffiti coded Immediate). |
| **Getting worse** (amber) | A problem from the last report is now more serious, more urgent, more than 10% bigger, or that part of the bridge got a lower condition rating. |
| **Not fixed** (amber) | A problem from the last report is still there, unchanged, with no matching repair logged in between. The same label covers "Repaired, but back": a matching repair was logged, yet the problem was reported again. |
| **To schedule** (grey) | Only new problems, and at least one of them should be fixed in the next maintenance cycle or sooner ("Prioritize" urgency or higher). |
| **Minor only** (green) | Only routine upkeep items. |

Urgent beats Getting worse, which beats Not fixed. So a bridge with one urgent problem and three unfixed ones shows **Urgent**, and its page lists every problem with its own label. The app explains these rules under **How labels work**.

---

## Is this AI?

**The workflow itself uses no AI.** Every step that produces a label, date, cost or draft is ordinary code following written rules. The only AI is the optional **Ask Hindsight** chat (see below), which reads those results; it never creates them.

| Step | How it is done |
|---|---|
| Reading PDFs | A text reader for the fixed report layout |
| "Is this the same problem?" | Same bridge part plus at least 85% wording overlap (`difflib`) |
| "Was it fixed?" | Look up matching repair types in the work-order log between the two dates |
| Who, when and how much | Crew calendar rules, bid-price lookups, STIP text search |
| Plain language | A hand-written translation table |
| Drafts | Fill-in-the-blank templates |

This was a deliberate choice. When the tool says a problem was "not fixed since 2022", an engineer can see exactly why: the same sentence appears in both reports and there is no matching work order in between. The tool gives the same answer every time, and every claim on screen links to the page or record it came from.

**Limits of the rule-based approach.** It relies on reports using consistent wording, which the simulated reports do. Real reports written by different inspectors would need fuzzier matching. That is the natural place to add an AI model such as Grok:

- reading scanned PDFs;
- matching problems described in different words;
- suggesting a repair type when no rule covers a finding.

AI output would be labelled and checked against the source, and the code would refuse any text that contains numbers not found in the data.

### The Ask Hindsight chat

The chat uses **Claude Sonnet 5.5 at low effort** (fast, inexpensive answers). It runs through the app's own server route, `web/app/api/chat/route.ts`, so the API key never reaches the browser.

- **What it knows.** Each question is sent with a compact summary of all 60 bridges: name, label, condition, traffic, funding, headline and problems. If a bridge is open, its full page goes too: problems with their history, next steps, plan and recent work orders.
- **Rules it follows.** Answer only from that data, and say so when something isn't there. Copy numbers exactly. Name the bridge number every time, so the app can turn it into a link to that bridge. Use plain language.
- **What it can't do.** It cannot change data, approve drafts or send anything.

To enable it, put `CLAUDE_API_KEY=...` in `web/.env.local` (see `web/.env.example`). Without a key, the rest of the app works normally and the chat says it is unavailable.

## Who it's for

**The MassDOT District Bridge Engineer (DBE). At a town, the DPW director or town engineer.**

The District Bridge Inspection Engineer checks that a report is correct. The DBE decides what gets fixed and owns the backlog. Deficiencies coded "Prioritize" wait "when funds and/or manpower available" ([MassDOT Bridge Inspection Handbook, ch. 4 §4.6.4](https://www.mass.gov/doc/chapter-4-field-inspection-data-collecting-report-writing-and-report-review-issued-52015/download)), and a recommendation can sit there for three inspection cycles. The inspection reviewer gets the prior-cycle comparison as a side benefit. The tool never acts as the reviewer: federal rules require a different, named person to review each report ([23 CFR 650.313(p)](https://www.law.cornell.edu/cfr/text/23/650.313)).

## How it fits with 4D and BrM

- **4D**, MassDOT's in-house Bridge Inspection Management System, is the system of record: report forms, ratings, element data, deficiency codes and sign-off.
- **AASHTOWare BrM** ranks the whole network and forecasts each bridge's condition 15 years out.
- **Hindsight** handles follow-through on one bridge: what was recommended, whether it was done, and what to do next. It reads their exports and the report PDF, and writes nothing back.

## Selling points

1. Connects "the inspector recommended it" to "someone did it", across reports, work orders and funding that live in separate systems.
2. Reads the written findings, not just the 0 to 9 ratings, so it catches a repeated recommendation even when the rating stays flat.
3. Produces a packet for one bridge, ready to act on: cost range from MassDOT bid prices, funding status, crew or procurement path, and draft paperwork.
4. Works for towns, which get only the report PDF.
5. Every flag cites its report page, every draft is stamped with the model that wrote it, and every human decision is logged.

## Rules we hold to

- **An engineer approves, edits or rejects every draft.** Nothing is sent or written back on its own. Critical findings follow MassDOT's existing phone-first procedure; the tool only flags them for attention.
- **Never name or rank a contractor.** Public construction goes to the lowest responsible, eligible bidder ([M.G.L. c. 30 §39M](https://malegislature.gov/Laws/GeneralLaws/PartI/TitleIII/Chapter30/section39m)), and bidders must be prequalified by MassDOT. Suggest the in-house crew, an existing district contract, or a competitive bid.
  - Wrong: "Recommend Acme Construction, $85K."
  - Right: "Concrete patch repair, $40K to $90K from 3 recent MassDOT bids. Options: District 6 bridge maintenance crew (about 3 days), the existing district contract, or a competitive bid among MassDOT-prequalified bidders."
- **"Not in the STIP" is not "unfunded".** The Statewide Transportation Improvement Program (STIP) can group small projects into one line ([23 CFR 450.218(j)](https://www.ecfr.gov/current/title-23/chapter-I/subchapter-E/part-450/subpart-B/section-450.218)). Chapter 90 aid, Small Bridge Program grants and maintenance budgets never list bridges by name. Say "No STIP project names this bridge; funding unconfirmed."
- **Costs are planning ranges** with their bid sources, not quotes.
- **Disclose the model.** Text a model wrote carries a stamp: model name and version, date, rule set, the report pages it used, and who reviewed it, with their decision. For example: `Drafted by Grok [model, version], Dec 5 2026 · Rules: MassDOT Handbook ch. 4 · Sources: 2025 report p. 3, 2023 report p. 4 · Reviewed: J. Doe, DBE · Edited`. This follows the [City of Boston's generative AI guidance](https://www.boston.gov/government/cabinets/innovation-and-technology/city-boston-generative-artificial-intelligence-gen-ai) to disclose the model, its version and who edited the output.

---

## The data

| Data | Source | Real or simulated |
|---|---|---|
| Inspection reports (90 PDFs) | Organizer dataset | Simulated |
| Work orders, crew calendar | Organizer dataset | Simulated |
| Bridge list, condition ratings since 1992 | Federal National Bridge Inventory (via organizers) | Real |
| Unit prices | MassDOT 2026 bid results (via organizers) | Real |
| Funding plan | [MassDOT FFY 2026–2030 STIP, Revision 10](https://www.mass.gov/doc/ffy-2026-2030-stip-investments-report-highway-as-of-832026/download) | Real |
| Bridge photos | Satellite view from Esri World Imagery, centred on each bridge's federal coordinates | Real |
| Everyday bridge and road names | OpenStreetMap, within 60 m of each bridge | Real |

The simulated records are not real bridge conditions.

---

## Try it

```bash
# one-time setup
uv venv --python 3.9 && uv pip install pypdf openpyxl
.venv/bin/python -m followthrough fetch          # organizer data, STIP and photos

# rebuild the data (a built copy is already committed)
FT_TODAY=2026-12-05 .venv/bin/python -m followthrough build

# run the app (add CLAUDE_API_KEY to web/.env.local for the chat)
cd web && pnpm install && pnpm dev               # open http://localhost:3000/bridges
```

Tests: `.venv/bin/python -m unittest discover tests -v`

## Repository map

- [`followthrough/`](followthrough/): the pipeline (the package keeps its original name) (`parse_report` → `compare` → `integrations` → `plain` / `drafts` → `pipeline`).
- [`config/`](config/): the rules and the plain-language table. Edit these, not the code.
- [`web/`](web/): the Next.js app. The screen is `/bridges`; the chat endpoint is `/api/chat`.
- [`followthrough/models.py`](followthrough/models.py) and [`docs/CONTRACT.md`](docs/CONTRACT.md): the shared data contract.
- [`CLAUDE.md`](CLAUDE.md): notes for contributors and coding agents.
