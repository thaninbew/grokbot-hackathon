# pyright: basic, reportOptionalSubscript=false
"""Build data/processed/dataset.json (and the copy the web app serves) from the raw inputs."""

from __future__ import annotations

import shutil
from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List, Optional

from followthrough import CONTRACT_VERSION
from followthrough import priority
from followthrough.audit import build_log, load_ledger, write_log
from followthrough.compare import classify, compare_bridge, counts
from followthrough.config import CURRENT_DIR, PRIOR_DIR, PROCESSED, SCANNED_DIR, WEB_PUBLIC, today
from followthrough.drafts import OPEN_STATUSES, attention_for, build_drafts, next_steps_for
from followthrough.explain import explain_views
from followthrough.hindsight import hindsight_views
from followthrough.flags import flags_for, history_for_report
from followthrough.integrations import CrewPlanner, funding_for, index_stip, price_for
from followthrough.load import (
    load_bridges, load_crews, load_history, load_pay_items, load_rules, load_stip, load_work_orders,
)
from followthrough.models import (
    BridgeView, Condition, DashboardSummary, Dataset, ExtractionCheck, Finding, FindingStatus, FlagCode,
    FundingMatchType, Report, dump_json, rating_int,
)
from followthrough.parse_report import parse_report
from followthrough.names import load_names
from followthrough.photos import photo_info
from followthrough.plain import build_plain, load_plain


def _key(report: Report, bridges: dict) -> Optional[str]:
    if report.structure_number and report.structure_number in bridges:
        return report.structure_number
    prefix = (report.bdept or "").replace("-", "") + (report.bin or "")
    return next((sn for sn in bridges if sn.startswith(prefix)), None)


def build() -> Dataset:
    rules = load_rules()
    bridges = load_bridges()
    history = load_history()
    work_orders = load_work_orders()
    crews = load_crews()
    pay_items = load_pay_items()
    stip = load_stip()
    stip_idx = index_stip(stip)
    now_day = today()
    planner = CrewPlanner(crews, work_orders, rules, now_day)
    plain_cfg = load_plain()
    osm_names = load_names()
    records_start = min(w.date_opened for w in work_orders if w.date_opened)

    current_reports = [parse_report(p) for p in sorted(CURRENT_DIR.glob("*.pdf"))]
    prior_reports = [parse_report(p) for p in sorted(PRIOR_DIR.glob("*.pdf"))]
    scanned = [parse_report(p) for p in sorted(SCANNED_DIR.glob("*.pdf"))]

    by_bridge_cur: Dict[str, List[Report]] = defaultdict(list)
    by_bridge_prior: Dict[str, List[Report]] = defaultdict(list)
    for r in current_reports:
        k = _key(r, bridges)
        if k:
            by_bridge_cur[k].append(r)
    for r in prior_reports:
        k = _key(r, bridges)
        if k:
            by_bridge_prior[k].append(r)
    wo_by_bridge: Dict[str, list] = defaultdict(list)
    for w in work_orders:
        wo_by_bridge[w.structure_number or ""].append(w)

    est_hours: Dict[str, Optional[float]] = {}
    for wt, spec in rules["work_types"].items():
        hist = (spec.get("done_by_work_orders") or [None])[0]
        hrs = planner.hours.get(hist or "", [])
        est_hours[wt] = round(sorted(hrs)[len(hrs) // 2], 1) if hrs else None

    views: List[BridgeView] = []
    for sn, reps in by_bridge_cur.items():
        bridge = bridges[sn]
        reps = sorted(reps, key=lambda r: r.inspection_date or "")
        routine = [r for r in reps if r.inspection_type and r.inspection_type.value == "routine"]
        current = routine[-1] if routine else reps[-1]
        later_specials = [r for r in reps if r is not current and (r.inspection_date or "") >= (current.inspection_date or "")]
        others = [r for r in reps if r is not current]
        prior_list = sorted(by_bridge_prior.get(sn, []), key=lambda r: r.inspection_date or "")
        prior = prior_list[-1] if prior_list else None
        extra_findings: List[Finding] = [f for r in later_specials for f in r.findings]
        wos = sorted(wo_by_bridge.get(sn, []), key=lambda w: w.date_opened or "", reverse=True)
        comparisons = compare_bridge(current, prior, extra_findings, wos, rules)
        findings: Dict[str, Finding] = {f.finding_id: f for r in [current, *others, *(prior_list)] for f in r.findings}
        open_ids = [c.current_finding_id for c in comparisons if c.current_finding_id and c.status in OPEN_STATUSES]
        work_types = {fid: classify(findings[fid], rules) for fid in open_ids}
        unmapped = [findings[fid] for fid, wt in work_types.items() if not wt]
        prices = {fid: price_for(findings[fid], wt, rules, pay_items) for fid, wt in work_types.items() if wt}
        crew = {fid: planner.plan(findings[fid], wt, bridge) for fid, wt in work_types.items() if wt}
        flags = flags_for([current, *others, *(prior_list)], findings, comparisons, history.get(sn, []), unmapped)
        funding = funding_for(bridge, stip_idx, stip)
        drafts = build_drafts(bridge, current, prior, findings, comparisons, work_types,
                              {k: v for k, v in crew.items() if v}, {k: v for k, v in prices.items() if v}, now_day, est_hours)
        steps = next_steps_for(bridge, current, prior, findings, comparisons, work_types,
                               {k: v for k, v in crew.items() if v}, funding, drafts, flags)
        attention = attention_for(flags, comparisons, findings)
        max_urg = max([f.urgency.rank for f in current.findings + extra_findings if f.urgency] or [0])
        views.append(BridgeView(
            bridge=bridge, current_report=current, prior_report=prior, other_reports=others,
            rating_history=history.get(sn, []), comparisons=comparisons, work_orders=wos, funding=funding,
            prices=[p for p in prices.values() if p], crew_matches=[c for c in crew.values() if c], flags=flags,
            next_steps=steps, drafts=drafts, status_counts=counts(comparisons), attention=attention,
            sort_key=[attention.order, -max_urg, -(bridge.adt or 0)],
        ))
        views[-1].extra["plain"] = build_plain(views[-1], findings, work_types, plain_cfg, now_day, rules, records_start, osm_names.get(bridge.bdept))
        photo = photo_info(f"{bridge.bdept}_{bridge.bin}")
        if photo:
            views[-1].extra["photo"] = photo
    priority.apply(views, now_day)  # tiers + score; re-sorts views (skills/bridge-priority/SKILL.md)
    explain_views(views)
    hindsight_views(views)

    # summary
    check = ExtractionCheck()
    for r in current_reports + prior_reports:
        k = _key(r, bridges)
        h = history_for_report(history.get(k or "", []), r.inspection_date)
        if not h or r.is_scanned:
            continue
        for name in ("deck", "superstructure", "substructure"):
            a, b = rating_int(getattr(r.ratings, name)), rating_int(getattr(h.ratings, name))
            if a is None or b is None:
                continue
            check.total += 1
            if a == b:
                check.matched += 1
            else:
                check.mismatches.append(f"{r.bdept} {r.inspection_date[:4]} {name}: report {a}, NBI {b}")
    poor = [b for b in bridges.values() if b.condition == Condition.POOR]
    unfunded = [b for b in poor if not stip_idx.get(b.bdept)]
    digital_stems = {r.report_id for r in current_reports}
    needs_ocr = [r for r in scanned if r.report_id.replace("_SCANNED", "") not in digital_stems]
    all_cmp = [c for v in views for c in v.comparisons]
    summary = DashboardSummary(
        generated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"), contract_version=CONTRACT_VERSION,
        reports_read=sum(1 for r in current_reports + prior_reports if not r.is_scanned), bridges_with_reports=len(views),
        recommended_not_done=sum(1 for c in all_cmp if c.status == FindingStatus.REPEATED_NOT_DONE),
        worsened=sum(1 for c in all_cmp if c.status == FindingStatus.WORSENED),
        possible_critical=sum(1 for v in views for fl in v.flags if fl.code == FlagCode.POSSIBLE_CRITICAL_FINDING),
        poor_bridges_total=len(poor), poor_bridges_unfunded=len(unfunded), needs_ocr=len(needs_ocr), extraction_check=check,
        notes=[f"{len(scanned)} scanned copies found; their digital twins were parsed instead.",
               f"Pipeline date: {now_day.isoformat()}. Findings, work orders and crews are SIMULATED."],
        extra={"parse_incomplete": [r.report_id for r in current_reports + prior_reports if not r.is_scanned and not r.parse_complete],
               "stip_projects": len({p.project_id for p in stip}), "stip_bridge_numbers": len(stip_idx),
               "status_totals": counts(all_cmp),
               "funding_totals": {t.value: sum(1 for v in views if v.funding and v.funding.match_type == t) for t in FundingMatchType}},
    )
    summary.extra["nbi_watchlist"] = priority.watchlist(views)  # serious NBI records with no report on file
    return Dataset(summary=summary, bridges=views)


def write(ds: Dataset) -> None:
    dump_json(ds, PROCESSED / "dataset.json")
    dump_json(ds, WEB_PUBLIC / "data" / "dataset.json")
    write_log(build_log(list(load_ledger().values()),
                        notes=["One record per LLM call, from data/audit/llm_calls.jsonl. Decisions on drafts are "
                               "recorded in the browser approvals log."]))
    dest = WEB_PUBLIC / "reports"
    dest.mkdir(parents=True, exist_ok=True)
    for src_dir in (CURRENT_DIR, PRIOR_DIR):
        for pdf in src_dir.glob("*.pdf"):
            shutil.copy2(pdf, dest / pdf.name)
