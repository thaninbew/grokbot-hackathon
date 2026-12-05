# Grok Bot Hackathon: Bridges

Bridges track of the [Grok Bot Hackathon: Massachusetts Infrastructure](https://github.com/Enlaye/Grokathon) (Dec 5, 2026).

An agent that helps bridge maintenance managers prioritize urgent issues: it compares new inspection reports against previous ones, sorts findings into priority tiers, and maps bridge risk alongside weather and flood data, with an engineer approving every action.

Data: the organizers' public and simulated dataset in [Enlaye/Grokathon](https://github.com/Enlaye/Grokathon/tree/main/data/bridges). Simulated records are not real bridge conditions.

## Who it's for

**The MassDOT District Bridge Engineer (DBE). At a town, the DPW director or town engineer.**

The District Bridge Inspection Engineer checks that a report is correct. The DBE decides what gets fixed and owns the backlog. Deficiencies coded "Prioritize" wait "when funds and/or manpower available" ([MassDOT Bridge Inspection Handbook, ch. 4 §4.6.4](https://www.mass.gov/doc/chapter-4-field-inspection-data-collecting-report-writing-and-report-review-issued-52015/download)), and a recommendation can sit there for three inspection cycles. The inspection reviewer gets the prior-cycle comparison as a side benefit. The tool never acts as the reviewer: federal rules require a different, named person to review each report ([23 CFR 650.313(p)](https://www.law.cornell.edu/cfr/text/23/650.313)).

## How it fits with 4D and BrM

- **4D**, MassDOT's in-house Bridge Inspection Management System, is the system of record: report forms, ratings, element data, deficiency codes and sign-off.
- **AASHTOWare BrM** ranks the whole network and forecasts each bridge's condition 15 years out.
- **This tool** handles follow-through on one bridge: what was recommended, whether it was done, and what to do next. It reads their exports and the report PDF, and writes nothing back.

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

## Working on it

- Build plan: [`PROMPT.md`](PROMPT.md)
- Shared data contract: [`followthrough/models.py`](followthrough/models.py), explained in [`docs/CONTRACT.md`](docs/CONTRACT.md). An example bridge is in [`data/fixtures/B-16-061.json`](data/fixtures/B-16-061.json).
- Tests: `python -m unittest discover tests -v`
