# Data contract

The contract is `followthrough/models.py`. Everything that **produces** data writes these objects, and everything that **shows** data reads them. With that agreed up front, two people can work at the same time:

- **Pipeline person:** parser, comparison, funding, prices, crews, drafts. Their output is `data/processed/dataset.json`.
- **Dashboard person:** builds against `data/fixtures/B-16-061.json` now, then points the app at `data/processed/dataset.json` once the pipeline writes it. The shape is the same, so nothing in the UI should need to change.

It uses only the Python standard library and works on Python 3.9 or newer.

**For the Next.js app in `web/`:**
- `python -m followthrough.contract_export` writes `web/lib/contract.ts`, with the same types as `contract/types.ts`, and copies the fixtures into `web/lib/fixtures/`.
- In the app: `import type { Dataset } from "@/lib/contract"` and `import fixture from "@/lib/fixtures/B-16-061.json"`, then `const ds = fixture as Dataset`.
- When the pipeline writes `data/processed/dataset.json`, copy it next to the fixture, or serve it from `web/public/data/`.
- Suggested mapping onto the queue's existing flags: `POSSIBLE_CRITICAL` becomes critical, `WORSENED` and `NOT_DONE` become watch, and `NEW` and `NONE` become cleared.
 For a JavaScript or TypeScript front end, use `contract/types.ts` or `contract/followthrough.schema.json`. Both are generated from the same file.

## Quick start

```python
from followthrough.models import load_dataset, dump_json, FindingStatus

ds = load_dataset("data/fixtures/B-16-061.json")   # later: data/processed/dataset.json
view = ds.bridges[0]
view.bridge.bdept                  # "B-16-061"
view.current_report.findings[4]    # Finding(severity=Severity.CRITICAL, urgency=Urgency.ASAP, ...)
[c.status.plain_label for c in view.comparisons]   # ["Work logged, still there", "Not done", ...]
view.next_steps[0].action          # "Ask the District Bridge Inspection Engineer to review fascia beam 1 today."
dump_json(ds, "data/processed/dataset.json")
```

## The objects

| Object | What it is | Produced by | Main readers |
|---|---|---|---|
| `Dataset` | The whole file: `summary` plus one `BridgeView` per bridge | pipeline | every page |
| `DashboardSummary` | The KPI tiles, plus `extraction_check` | pipeline | Home, Data and checks |
| `BridgeView` | Everything about one bridge, in story order | pipeline | Home (row), Bridge detail |
| `Bridge` | NBI 2025 facts (REAL/DERIVED) | `load.py` | facts card, map |
| `RatingHistoryPoint` | One NBI year of ratings | `load.py` | history chart |
| `Report`, `Finding` | One inspection PDF and its deficiency rows | `parse_report.py` | "What changed" |
| `WorkOrder` | Maintenance record (SIMULATED); also the shape of a work-order draft | `load.py` | "Was it done?" |
| `Comparison` | One row of the current-vs-previous comparison, with the work-order check | `compare.py` | "What changed", status chips |
| `StipProject`, `FundingMatch` | STIP rows and whether one names the bridge | `funding.py` | Funding panel |
| `PayItem`, `PriceEstimate` | Real bid prices and the planning-level range | `pricing.py` | Cost panel |
| `Crew`, `CrewMatch` | Crew calendar and who can do the work, and when | `crews.py` | "Who can do it" |
| `Flag` | A plain-language warning, with its evidence | `flags.py` | Flags panel |
| `NextStep` | Up to 3 plain-language actions, linked to drafts | `drafts.py` | Next steps |
| `Draft` | Paperwork: work order, critical deficiency log, FHWA status report, follow-up notice | `drafts.py` | Drafts panel |
| `ApprovalLogEntry` | One approve, edit or reject action, saved to `data/app/approvals.csv` | the app | Approvals log |
| `SourceRef` | Where any value came from: file, page or row, and REAL or SIMULATED | everyone | "Show page", badges |

### Vocabularies (enums)

- `FindingStatus`: NEW, WORSENED, REPEATED_NOT_DONE, REPEATED_WORK_LOGGED, RESOLVED, NO_PRIOR_REPORT. Each has a `.plain_label` for the UI.
- `Attention`: POSSIBLE_CRITICAL, WORSENED, NOT_DONE, NEW, NONE. This is the "most serious thing" chip, and `.order` gives the placeholder sort.
- `Severity` and `Urgency` follow the report legend. Each has a `.rank` for comparisons.
- `FlagCode`, `DraftKind`, `DraftStatus`, `ReviewAction`, `FundingMatchType`, `SourceLabel`, `Condition`, `InspectionType`, `ParseMethod`.

### Changes in 0.2.0

- New `FlagCode.URGENCY_SEVERITY_MISMATCH`: a finding coded Minor or Moderate but Immediate. It no longer counts as possibly critical; it is flagged for a check instead.

### Fields kept in `BridgeView.extra`

- `extra.plain` (built by `followthrough/plain.py`): the general-audience layer the `/bridges` screen shows first. It holds:
  - `name`, `facts`, `inspected`, `headline` and `summary[]`;
  - `stats[]` (`icon`, `value`, `label`, `tone`), `no_follow_through_since` and `unfixed_count`;
  - `problems[]`: `problem`, `why`, `tag`, `tone`, `minor`, `inspector_words`, `source`, `status`, `first_reported`, `waiting`, `fixed_since_first`, `repair_after_inspection`, `last_work`, `pending[]`, `history`, `timeline[]`;
  - `steps[]`: `when`, `text`, `why`, `draft_ids`;
  - `plan[]`: `fix`, `who`, `when`, `cost`, `cost_detail`, `notes`, `draft_ids`;
  - `plan_total`, `funding` and `counts`.

  The TypeScript shape is `Plain` in `web/lib/ft.ts`.
- `extra.photo`: `{src, kind: "satellite", credit}`, where `src` is `/photos/<BDEPT>_<BIN>.jpg` (from `followthrough/photos.py`).

## Rules while we both work on it

1. **Only add, never break.** New fields get a default (`None` or an empty list). Do not rename or delete a field without telling your partner first.
2. **Experiment in `extra`.** Every object has an `extra: dict`. Put trial fields there, and promote them to real fields once they stick. If a file contains keys this version does not know, `from_dict` puts them into `extra`, so a newer file still loads with older code.
3. **After any change to models.py:**
   - bump `CONTRACT_VERSION`;
   - run `python -m followthrough.contract_export`;
   - run `python -m unittest discover tests -v`. One test fails if the generated files are stale.
4. **Never guess.** A missing value is `None`, and the UI shows "not in the data".
5. **Labels.** Every number shown in the UI should have a `SourceRef`, so the panel can show REAL or SIMULATED.

## Conventions

- Dates are ISO strings (`2026-12-05`). Timestamps are ISO 8601 with a timezone.
- Join bridges on `structure_number`. Reports print it in the header. If the full number fails, fall back to `bdept` plus `bin`.
- NBI coordinates are decoded to decimal degrees, with west as negative. See `followthrough/nbi.py`.
- `SourceRef.file` is a path relative to the organizer repo root (`data/bridges/...`), a path relative to our repo, or a URL.

## The fixture

`scripts/build_fixture_b16061.py` builds `data/fixtures/B-16-061.json` from the organizer CSVs. The report findings were typed in by hand from the two PDFs, because the parser does not exist yet. Regenerate it after changing the contract:

```
python scripts/build_fixture_b16061.py --data-dir data/raw/grokathon/data/bridges
```

What the fixture contains, all checked against the files:

- **Bridge:** I-90 westbound over Parsons Street, about 66,000 vehicles a day, on the NHS, rated Fair (ratings 6/5/6).
- **Railing:** the railing was repaired (work order WO-B-000772) after the 2022 inspection, but it is reported again in 2024.
- **Flange section loss and failed paint:** both repeat from 2022, and neither has a matching work order in between. An emergency shoring order, WO-B-000762, is noted for the engineer to check.
- **New in 2024:** a Critical finding, "load path compromised", while the superstructure rating is still 5 and the urgency is ASAP.
- **Funding:** no STIP project names this bridge.
- **Prices:** railing comes to about $22,000 to $26,000 at the guardrail TL-3 unit price. Steel is about $40 to $69 per pound, with no total because the report counts members, not pounds.
- **Crews:** state crews cannot do steel work, and the contractor is booked through 2027-02-28.
- **Extraction check:** all 6 of the report ratings match the NBI history.

## LLM-written fields

Any field Claude writes goes through `followthrough.llm.ask_claude` and sets `written_by` / `created_by` to `llm:<model>` (for example `llm:claude-haiku-5-5`). When it returns `None`, keep the template text or leave the value `None`.
