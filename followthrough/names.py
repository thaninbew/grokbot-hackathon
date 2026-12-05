"""Everyday names for each bridge from OpenStreetMap (road names such as "Massachusetts Turnpike",
and official bridge names where mapped), so people can search the way they talk.

    python -m followthrough names

Writes data/external/osm/bridge_names.json (committed; ODbL, (c) OpenStreetMap contributors).
Only bridge ways within RADIUS metres of the bridge's NBI coordinates are used.
"""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Dict, List

from followthrough.config import CURRENT_DIR, ROOT

OUT = ROOT / "data" / "external" / "osm" / "bridge_names.json"
ENDPOINTS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
]
RADIUS = 60
CREDIT = "© OpenStreetMap contributors (ODbL)"


def _post(q: str) -> List[dict]:
    body = urllib.parse.urlencode({"data": q}).encode()
    last = None
    for url in ENDPOINTS:
        try:
            req = urllib.request.Request(url, data=body, headers={"User-Agent": "hindsight-hackathon/0.1"})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read()).get("elements", [])
        except Exception as e:  # noqa: BLE001 - try the next mirror
            last = e
    raise RuntimeError(f"all Overpass endpoints failed: {last}")


def _dist_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    import math
    dx = (lon2 - lon1) * 111320 * math.cos(math.radians((lat1 + lat2) / 2))
    dy = (lat2 - lat1) * 110540
    return math.hypot(dx, dy)


def names_for_all(points: Dict[str, tuple]) -> Dict[str, Dict[str, List[str]]]:
    """One Overpass request for every bridge; each mapped bridge way is credited to bridges within RADIUS."""
    arounds = "".join(f"way(around:{RADIUS},{lat},{lon})[bridge][bridge!=no];" for lat, lon in points.values())
    elements = _post(f"[out:json][timeout:170];({arounds});out tags geom;")
    out = {k: {"bridge_names": [], "roads": [], "refs": [], "ways": []} for k in points}
    for e in elements:
        t = e.get("tags", {})
        geom = e.get("geometry") or []
        for key, (lat, lon) in points.items():
            if not any(_dist_m(lat, lon, g["lat"], g["lon"]) <= RADIUS for g in geom):
                continue
            rec = out[key]
            for k in ("bridge:name", "official_name"):
                if t.get(k) and t[k] not in rec["bridge_names"]:
                    rec["bridge_names"].append(t[k])
            if t.get("name") and t["name"] not in rec["roads"]:
                rec["roads"].append(t["name"])
            if t.get("ref") and t["ref"] not in rec["refs"]:
                rec["refs"].append(t["ref"])
            way = {k: t[k] for k in ("name", "ref", "bridge:name", "official_name") if t.get(k)}
            if way and way not in rec["ways"]:
                rec["ways"].append(way)
    return out


def load_names() -> Dict[str, dict]:
    if not OUT.exists():
        return {}
    return json.loads(OUT.read_text(encoding="utf-8")).get("bridges", {})


def main() -> None:
    from followthrough.load import load_bridges

    bridges = load_bridges()
    keys = {"_".join(p.name.split("_")[:2]) for p in CURRENT_DIR.glob("*.pdf")}
    points = {b.bdept: (b.lat, b.lon) for b in bridges.values()
              if f"{b.bdept}_{b.bin}" in keys and b.lat is not None and b.lon is not None}
    out = names_for_all(points)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"credit": CREDIT, "radius_m": RADIUS, "bridges": out}, indent=1, ensure_ascii=False),
                   encoding="utf-8")
    named = sum(1 for v in out.values() if v["bridge_names"])
    print(f"names: {len(out)} bridges, {named} with an official bridge name -> {OUT}")


if __name__ == "__main__":
    main()
