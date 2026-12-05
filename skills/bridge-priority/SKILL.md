---
name: bridge-priority
description: Decision rules for ranking bridge inspection findings and choosing the next action in Follow-Through. Use whenever you rank, explain a rank, filter by priority, draft a next step or route a finding to a crew, contractor or capital project.
---

# Bridge priority and action rules (Follow-Through v1)

The code enforces these rules in `followthrough/priority.py`, which reads its numbers from `config/rules.json`. This file states the same rules in words.
- **Coding agent:** implement and test the code against this file.
- **Grok:** use this file to explain and query decisions. Never compute a tier yourself, and never override one.
- **If code and this file disagree,** the code wins and the mismatch is a bug to report.

## 0. Hard boundaries

1. Decision support only. Never certify a bridge as safe, never authorize a repair, never issue a work order and never order a closure. Every action ends as a **draft** that a named engineer approves, edits or rejects.
2. Never invent data. A missing value is shown as "not in the data". Every number shown must have a source: file and page, NBI field or work order ID.
3. SIMULATED findings are not real bridge conditions. Keep the REAL/SIMULATED label next to every value.
4. The tool flags a **possible** critical finding. Only an engineer confirms one.

## 1. Tier: rules decide, no weights, no AI

Assign the **first** tier that matches. Tier is assigned per finding and per bridge separately.

**Finding tier**

| Tier | Rule (any one is enough) | Deadline |
|---|---|---|
| **P0 – act today** | severity = Critical · urgency = Immediate · text matches critical-structural wording ("100% section loss", "load path compromised", "perforated", "failure") even if coded lower | 24 h |
| **P1 – within weeks** | urgency = ASAP · severity = Severe · comparison status = WORSENED · status = REPEATED_NOT_DONE and urgency ≠ Schedule · flag WORK_DONE_PROBLEM_PERSISTS | 30 days |
| **P2 – next cycle** | urgency = Prioritize · severity = Moderate · REPEATED_NOT_DONE at Schedule | 365 days |
| **P3 – routine** | everything else (Minor / Schedule) | 730 days |

**Bridge tier.** The bridge's tier is the highest of its findings' tiers. The bridge is also raised to **P0** if any of these is true:
- any NBI rating (items 58–62) is 2 or lower;
- channel or scour rating (item 61) is 2 or lower;
- the report says posting is required but NBI item 41 is still "A" (open);
- NBI item 41 is K (closed), D (temporary shoring) or E (temporary structure).

A bridge-level rule never raises the tier of the bridge's individual findings.

**QA lane (separate from tiers).** These go to the District Bridge Inspection Engineer (DBIE) to check the report itself, not to a crew:
- EXTRACTED_RATING_DIFFERS_FROM_NBI
- RATING_FINDING_MISMATCH
- INSPECTOR_NOTED_INCONSISTENCY
- CRITICAL_NOT_IMMEDIATE (this one is also P0)

Sources: MassDOT Bridge Inspection Handbook ch. 4, §4.5.8 (Critical-Structural and Critical-Hazard deficiencies must be coded Immediate) and urgency codes I / A / P; 23 CFR 650.313(q) critical findings.

## 2. Order inside a tier (score 0–100, explainable)

`score = 100 × (0.35 × exposure + 0.30 × condition + 0.35 × overdue)`

- **exposure** = 0.6 × min(1, log10(ADT+1)/5) + 0.2 × (on NHS) + 0.2 × min(detour_km/20, 1)
- **condition** = (9 − lowest NBI rating) / 9
- **overdue** = min(days since report ÷ deadline for its urgency, 3) / 3. Deadlines: Immediate 1, ASAP 30, Prioritize 365, Schedule 730.

The score only orders items **within** a tier. It never moves an item to another tier. Funding and crew availability **do not** change the score; they decide the action (section 3).

Ties: older report first, then higher ADT, then structure number.

## 3. Action routing: what happens next

For each P0 to P2 finding, map it to a work type with `config/rules.json`, then check whether it can be done. Return exactly one route:

| Route | When | Draft produced |
|---|---|---|
| **READY_IN_HOUSE** | a district crew lists the capability in CAN_DO, and is not booked, and no season rule blocks it | Work order draft |
| **LATER_IN_HOUSE** | a crew can do it, but it is booked or winter-blocked (no deck concrete or joint work Dec 1 – Mar 31) | Work order draft with the earliest start date, plus a stopgap measure if P0/P1 |
| **CONTRACTOR** | the work needs structural steel repair, bearing replacement or scour countermeasures, or a CANNOT_DO match | Contractor task request, with the contractor's booked-through date |
| **CAPITAL** | contract work, P0/P1, and no STIP project names the bridge (v1 test: `contractor_needed` and funding NONE) | Capital referral plus a stopgap measure |
| **NEEDS_DETAIL** | no rule maps the finding | Ask the engineer to classify it; never guess |

**Stopgap measures (P0/P1 whenever the route is not READY_IN_HOUSE).** Propose one or more of these for the engineer to choose from. Never pick for them.
- a monitoring schedule set by the DBIE with the DBE (handbook §4.5.8);
- a shorter inspection interval;
- load re-rating, plus posting if required (MGL ch. 85 §34);
- emergency shoring through the on-call contractor.

**Invalid assignments to flag, never to propose:**
- emergency shoring or structural work assigned to an in-house crew;
- a "Deferred – winter" status on work the winter rule does not cover;
- a crew that is missing from the crew calendar;
- two open work orders for the same bridge and work type.

## 4. Approval

| Tier | Who approves | Extra requirements |
|---|---|---|
| P0 | Two people: drafter ≠ approver | Critical Deficiency Log draft (handbook Att. 4-13). FHWA 24-hour notice draft when NHS and closure or a fracture-critical member is involved. Monthly status report draft until resolved (23 CFR 650.313(q)) |
| P1 | One named engineer | Reason required on reject or override |
| P2/P3 | One named engineer, batch approval allowed | — |

- Approving a draft whose route is CONTRACTOR, CAPITAL or LATER_IN_HOUSE as if it could start now needs a written override reason.
- Every action is appended to the audit log: time, reviewer, draft ID, draft hash, action and note.

## 5. Escalation

If an approved item passes its deadline without a matching closed work order, raise it one level:
1. crew / planner
2. District Bridge Engineer
3. District Highway Director

Show it as "Overdue N days", with the work order evidence.

## 6. How Grok must explain a rank

Use only the stored fields. Template:

> "**#{rank} · {tier}** because {tier rule that fired}. Inside {tier}: exposure {x} (ADT {adt}{, NHS}), condition {y} (lowest rating {r}), overdue {z} ({days} days vs {deadline}-day deadline). Next: {route} — {one-line action}. {blockers if any}."

- No new numbers, no safety judgements, no speculation about cause.
- If a field is missing, say "not in the data".

## 7. Worked example (from the real dataset; findings are SIMULATED)

**B-16-061, I-90 WB, ADT 66,035, NHS.**
- **Finding:** "Fascia beam 1: 100% section loss … load path compromised", coded Critical / ASAP.
- **Tier:** P0 (severity Critical; critical-structural wording; flag CRITICAL_NOT_IMMEDIATE also goes to the QA lane).
- **Score:** 77.3. Bridge rank #2 of 60; #1 is B-16-081, raised to P0 because its report says posting is required while NBI item 41 still reads open.
- **Route:** CAPITAL. Contract work (D6-CONTRACTOR booked through 2027-02-28), and no STIP project names the bridge.
- **Proposed stopgap measures:** DBIE monitoring schedule; load re-rating.
- **Approval:** two reviewers. Critical Deficiency Log draft created.
