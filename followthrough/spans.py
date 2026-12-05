"""Match each bridge point to its OpenStreetMap bridge way(s) so the map can draw the whole span.

NBI and MassDOT publish one point per bridge. OSM roads in Massachusetts come from the MassGIS
import and mark each bridge as its own way (`bridge=yes`, with `ref` and `name`). The Overpass
result for every bridge way near our points is stored in OSM_WAYS (the query is recorded in that
file) so builds stay offline; a way is kept only when its route number or
street name matches FACILITY_CARRIED, or when it sits almost on the point. NBI item 49
(structure length) is kept next to the OSM length so every match can be checked.
"""

from __future__ import annotations

import csv
import json
import math
import re

from followthrough.config import BRIDGES_DIR, ROOT, WEB_PUBLIC

OSM_WAYS = ROOT / "data" / "external" / "osm" / "overpass_bridge_ways.json"
OSM_SOURCE = "OpenStreetMap contributors (ODbL), via Overpass API"
AROUND_M = 80
MATCH_M = 30
TRIM_RATIO = 1.25
NEAR_M = 15
STOP = {"HWY", "ST", "RD", "AVE", "WB", "EB", "NB", "SB", "RP", "RT", "MT", "THE", "OF", "N", "S", "E", "W", "&"}


def _meters(a: tuple[float, float], b: tuple[float, float]) -> float:
    kx = math.cos(math.radians(a[1])) * 111320
    return math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110540)


def _dist_to_line(p: tuple[float, float], line: list[tuple[float, float]]) -> float:
    kx = math.cos(math.radians(p[1])) * 111320
    best = math.inf
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        ax, ay, bx, by = (x1 - p[0]) * kx, (y1 - p[1]) * 110540, (x2 - p[0]) * kx, (y2 - p[1]) * 110540
        dx, dy = bx - ax, by - ay
        t = max(0.0, min(1.0, -(ax * dx + ay * dy) / ((dx * dx + dy * dy) or 1)))
        best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best


def _length(line: list[tuple[float, float]]) -> float:
    return sum(_meters(a, c) for a, c in zip(line, line[1:]))


def _trim(line: list[tuple[float, float]], p: tuple[float, float], length: float) -> list[tuple[float, float]]:
    cum = [0.0]
    for a, c in zip(line, line[1:]):
        cum.append(cum[-1] + _meters(a, c))
    total = cum[-1]
    kx = math.cos(math.radians(p[1])) * 111320
    at, best = 0.0, math.inf
    for i, ((x1, y1), (x2, y2)) in enumerate(zip(line, line[1:])):
        ax, ay, bx, by = (x1 - p[0]) * kx, (y1 - p[1]) * 110540, (x2 - p[0]) * kx, (y2 - p[1]) * 110540
        dx, dy = bx - ax, by - ay
        t = max(0.0, min(1.0, -(ax * dx + ay * dy) / ((dx * dx + dy * dy) or 1)))
        d = math.hypot(ax + t * dx, ay + t * dy)
        if d < best:
            best, at = d, cum[i] + t * (cum[i + 1] - cum[i])
    start = min(max(0.0, at - length / 2), max(0.0, total - length))
    end = min(total, start + length)

    def point(s: float) -> tuple[float, float]:
        for i in range(1, len(cum)):
            if s <= cum[i] or i == len(cum) - 1:
                f = 0.0 if cum[i] == cum[i - 1] else (s - cum[i - 1]) / (cum[i] - cum[i - 1])
                (x1, y1), (x2, y2) = line[i - 1], line[i]
                return (x1 + f * (x2 - x1), y1 + f * (y2 - y1))
        return line[-1]

    inner = [line[i] for i in range(len(line)) if start < cum[i] < end]
    return [point(start), *inner, point(end)]


def _routes(text: str) -> set[str]:
    return set(re.findall(r"(?:^|[^A-Z])(?:I|US|ST|SR|RT|MA)\s?-?(\d{1,3})(?!\d)", text.upper()))


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[A-Z]+", text.upper()) if len(w) > 2 and w not in STOP}


def _matches(facility: str, tags: dict) -> str | None:
    if _routes(facility) & _routes(f" {tags.get('ref', '')}"):
        return "route"
    if _words(facility) & _words(tags.get("name", "")):
        return "name"
    return None


def _nbi_lengths() -> dict[str, float]:
    out: dict[str, float] = {}
    with (BRIDGES_DIR / "DERIVED_bridges.csv").open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            try:
                out[r["STRUCTURE_NUMBER_008"].strip()] = float(r["STRUCTURE_LEN_MT_049"])
            except (KeyError, ValueError):
                continue
    return out


def _osm_ways() -> list[dict]:
    return json.loads(OSM_WAYS.read_text(encoding="utf-8"))["elements"]


def build_spans() -> dict:
    dataset = json.loads((WEB_PUBLIC / "data" / "dataset.json").read_text(encoding="utf-8"))
    bridges = [v["bridge"] for v in dataset["bridges"] if v["bridge"].get("lon") is not None]
    ways = [
        {"id": w["id"], "tags": w.get("tags", {}), "line": [(g["lon"], g["lat"]) for g in w.get("geometry", [])]}
        for w in _osm_ways()
    ]
    lengths = _nbi_lengths()
    spans = {}
    for b in bridges:
        p = (b["lon"], b["lat"])
        near = sorted(
            ({**w, "d": _dist_to_line(p, w["line"]), "by": _matches(b["facility_carried"] or "", w["tags"])} for w in ways),
            key=lambda w: (w["by"] is None, w["d"]),
        )
        near = [w for w in near if w["d"] <= MATCH_M and (w["by"] or w["d"] <= NEAR_M)]
        if not near:
            continue
        best = near[0]
        key = (best["tags"].get("ref"), best["tags"].get("name"))
        line = list(best["line"])
        ids = [best["id"]]
        grew = True
        while grew:
            grew = False
            for w in near:
                if w["id"] in ids or (w["tags"].get("ref"), w["tags"].get("name")) != key:
                    continue
                seg = w["line"]
                if seg[0] == line[-1]:
                    line += seg[1:]
                elif seg[-1] == line[-1]:
                    line += seg[::-1][1:]
                elif seg[-1] == line[0]:
                    line = seg[:-1] + line
                elif seg[0] == line[0]:
                    line = seg[::-1][:-1] + line
                else:
                    continue
                ids.append(w["id"])
                grew = True
        osm_len = _length(line)
        nbi_len = lengths.get(b["structure_number"])
        drawn = line
        if nbi_len and osm_len > nbi_len * TRIM_RATIO:
            drawn = _trim(line, p, nbi_len)
        spans[b["structure_number"]] = {
            "bdept": b["bdept"],
            "lines": [[list(pt) for pt in drawn]],
            "osm_way_ids": ids,
            "osm_name": best["tags"].get("name"),
            "osm_ref": best["tags"].get("ref"),
            "matched_by": best["by"] or "nearest",
            "distance_m": round(best["d"], 1),
            "osm_length_m": round(osm_len, 1),
            "nbi_length_m": nbi_len,
            "drawn_length_m": round(_length(drawn), 1),
            "trimmed_to_nbi_length": drawn is not line,
        }
    return {"source": OSM_SOURCE, "around_m": AROUND_M, "spans": spans}


def write_spans() -> dict:
    out = build_spans()
    (WEB_PUBLIC / "data" / "bridge_spans.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    return out
