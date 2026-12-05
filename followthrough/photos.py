"""A picture for every bridge: a satellite view centred on its NBI coordinates (Esri World Imagery).

    python -m followthrough photos

Images are saved to web/public/photos/<BDEPT>_<BIN>.jpg (about 60 KB each) so the demo works offline.
Street-level photos (Wikimedia Commons geosearch) were tried and rejected: nearest results are often
unrelated buildings, and Google Street View / Mapillary need API keys.
"""

from __future__ import annotations

import time
import urllib.request
from typing import Dict, Optional

from followthrough.config import WEB_PUBLIC

PHOTO_DIR = WEB_PUBLIC / "photos"
EXPORT = ("https://server.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/export"
          "?bbox={x0},{y0},{x1},{y1}&bboxSR=4326&imageSR=3857&size=640,360&format=jpg&f=image")
CREDIT = "Satellite view: Esri, Maxar, Earthstar Geographics"
HALF_LAT, HALF_LON = 0.00075, 0.0018  # about 170 m x 300 m around the bridge


def photo_path(key: str):
    return PHOTO_DIR / f"{key}.jpg"


def fetch_photo(key: str, lat: Optional[float], lon: Optional[float]) -> bool:
    if lat is None or lon is None:
        return False
    out = photo_path(key)
    if out.exists() and out.stat().st_size > 5000:
        return True
    out.parent.mkdir(parents=True, exist_ok=True)
    url = EXPORT.format(x0=lon - HALF_LON, y0=lat - HALF_LAT, x1=lon + HALF_LON, y1=lat + HALF_LAT)
    req = urllib.request.Request(url, headers={"User-Agent": "followthrough-hackathon/0.1"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    if len(data) < 5000 or not data[:3] == b"\xff\xd8\xff":
        return False
    out.write_bytes(data)
    time.sleep(0.2)
    return True


def photo_info(key: str) -> Optional[Dict[str, str]]:
    if not photo_path(key).exists():
        return None
    return {"src": f"/photos/{key}.jpg", "kind": "satellite", "credit": CREDIT}


def main() -> None:
    from followthrough.config import CURRENT_DIR
    from followthrough.load import load_bridges

    bridges = load_bridges()
    with_reports = {"_".join(p.name.split("_")[:2]) for p in CURRENT_DIR.glob("*.pdf")}
    ok = 0
    for b in bridges.values():
        key = f"{b.bdept}_{b.bin}"
        if key in with_reports and fetch_photo(key, b.lat, b.lon):
            ok += 1
    print(f"photos: {ok} of {len(with_reports)} bridges in {PHOTO_DIR}")


if __name__ == "__main__":
    main()
