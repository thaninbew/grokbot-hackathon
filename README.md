# Follow-Through: Grok Bot Hackathon, Bridges track

**Every inspection recommendation, tracked until it's fixed.**

Built for the [Grok Bot Hackathon: Massachusetts Infrastructure](https://github.com/Enlaye/Grokathon) (Dec 5, 2026).

Every bridge in Massachusetts is inspected at least every two years. Each inspection report lists problems, such as rusting beams, cracked concrete or torn joint seals, and says how soon each one should be fixed. The trouble is what happens next. Reports pile up as PDFs, repairs are tracked somewhere else, and nobody lines the two up. The same problem can be written down in 2022, written down again in 2024, and still not be fixed.

Follow-Through does that lining-up automatically. For each bridge it answers three questions in plain language:

1. **What needs fixing?** The problems in the newest report, and which of them are old, getting worse, or urgent.
2. **What should happen next?** Who to call, which crew or contractor can do the repair and when, and roughly what it costs.
3. **Is there money for it?** Whether the state's 5-year funding plan already includes the bridge.

It also drafts the paperwork (work orders, critical-finding notices and federal status reports). An engineer reviews and approves every draft; nothing is ever sent automatically.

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

The program looks through the work-order log for repairs made between the two inspection dates. A rules file, [`config/rules.json`](config/rules.json), says which kind of repair fixes which kind of problem. For example, "paint failed, steel rusting" is fixed by "Spot-paint corroded steel", and "railing posts loose" by "Repair guardrail / bridge railing". Matching on the repair type is what lets it tell "not fixed" apart from "repaired, but back".

### Step 4: Add who, when, how much, and funding

For each repair still needed:

- **Who and when.** The crew calendar says which crews can do which jobs, when each crew is booked until, and the winter rule (no deck concrete or joint work from December to March). State crews cannot do structural steel, bearing or scour work, so those go to a hired contractor. The program picks the crew that can start soonest.
- **How much.** Prices come from MassDOT's real 2026 bid results for the same pay item (the range spans the engineer's estimate, the winning bid and the average of the other bids). Where the units line up, it multiplies by the quantity in the report (596 ft of railing at about $38 to $43 per ft, for example). Otherwise it says "needs a quote". These are rough planning ranges, not estimates.
- **Funding.** The program searches the state's real 5-year funding plan (the STIP) for the bridge's number. Only 7 of the 39 bridges in Poor condition are named in it.

### Step 5: Reword everything in plain language

Inspector wording is precise but hard for most people to follow ("Spalled bridge seat; bearing area reduced"). A translation table, [`config/plain_language.json`](config/plain_language.json), turns each kind of finding into everyday words ("Concrete has broken off where the beams rest on the end wall") and says why it matters. The original wording is always one hover away.

### Step 6: Draft the paperwork

From templates, the program fills in:

- a work order for each kind of repair;
- for possibly critical problems, a critical-deficiency log and the federal status report that 23 CFR 650.313(q) requires;
- a follow-up notice when a serious problem from the last report is still there.

An engineer opens a draft, can edit it, and presses **Approve**, which records "approved, not sent".

### How the order of bridges is decided

Bridges are listed most urgent first: possibly critical problems, then problems getting worse, then problems left unfixed, then new ones. Ties go to the bridge carrying more traffic.

---

## Is this AI?

**No. There is no AI model anywhere in the current workflow, and no API key is needed.** Every step is ordinary code following written rules:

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

The simulated records are not real bridge conditions.

---

## Try it

```bash
# one-time setup
uv venv --python 3.9 && uv pip install pypdf openpyxl
.venv/bin/python -m followthrough fetch          # organizer data, STIP and photos

# rebuild the data (a built copy is already committed)
FT_TODAY=2026-12-05 .venv/bin/python -m followthrough build

# run the app
cd web && pnpm install && pnpm dev               # open http://localhost:3000/bridges
```

Tests: `.venv/bin/python -m unittest discover tests -v`

## Repository map

- [`followthrough/`](followthrough/): the pipeline (`parse_report` → `compare` → `integrations` → `plain` / `drafts` → `pipeline`).
- [`config/`](config/): the rules and the plain-language table. Edit these, not the code.
- [`web/`](web/): the Next.js app; the screen is `/bridges`.
- [`followthrough/models.py`](followthrough/models.py) and [`docs/CONTRACT.md`](docs/CONTRACT.md): the shared data contract.
- [`CLAUDE.md`](CLAUDE.md): notes for contributors and coding agents.
