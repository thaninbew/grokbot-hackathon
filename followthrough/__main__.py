"""CLI: python -m followthrough [fetch|photos|names|build|check|spans|all]"""

from __future__ import annotations

import json
import sys

from followthrough.config import PROCESSED


def _check() -> None:
    data = json.loads((PROCESSED / "dataset.json").read_text(encoding="utf-8"))
    s = data["summary"]
    ec = s["extraction_check"]
    print(f"reports read: {s['reports_read']}  bridges with reports: {s['bridges_with_reports']}")
    print(f"not done: {s['recommended_not_done']}  worsened: {s['worsened']}  possible critical: {s['possible_critical']}")
    print(f"poor bridges with no STIP project: {s['poor_bridges_unfunded']} of {s['poor_bridges_total']}")
    print(f"extraction check: {ec['matched']} of {ec['total']} ratings match NBI history")
    print(f"status totals: {s['extra']['status_totals']}")
    print(f"funding: {s['extra']['funding_totals']}  parse incomplete: {s['extra']['parse_incomplete']}")
    att = {}
    for b in data["bridges"]:
        att[b["attention"]] = att.get(b["attention"], 0) + 1
    print(f"attention: {att}")


def main(argv=None) -> None:
    cmd = (argv or sys.argv[1:] or ["all"])[0]
    if cmd in ("fetch", "all"):
        from followthrough.fetch import main as fetch
        fetch()
    if cmd == "names":
        from followthrough.names import main as names
        names()
    if cmd == "photos":
        from followthrough.photos import main as photos
        photos()
    if cmd in ("build", "all"):
        from followthrough.pipeline import build, write
        write(build())
        print(f"wrote {PROCESSED / 'dataset.json'} and web/public/data/dataset.json")
    if cmd == "spans":
        from followthrough.spans import write_spans
        n = len(write_spans()["spans"])
        print(f"wrote web/public/data/bridge_spans.json ({n} bridges with an OSM span)")
    if cmd in ("check", "build", "all"):
        _check()


if __name__ == "__main__":
    main()
