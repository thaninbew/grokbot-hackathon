"""Download the inputs: a sparse clone of the organizer data, the STIP workbook and bridge photos.

    python -m followthrough fetch
"""

from __future__ import annotations

import shutil
import subprocess
import urllib.request

from followthrough.config import BRIDGES_DIR, ORG_REPO_URL, RAW, STIP_FILE, STIP_URL

SPARSE_PATHS = [
    "data/bridges/docs/SIMULATED_inspection_reports",
    "data/bridges/docs/SIMULATED_inspection_reports_prior",
    "data/bridges/docs/SIMULATED_scanned",
]  # cone mode also brings the CSVs that sit directly in data/bridges/


def fetch_org_data() -> None:
    if (BRIDGES_DIR / "DERIVED_bridges.csv").exists():
        print(f"organizer data already present at {RAW}")
        return
    RAW.parent.mkdir(parents=True, exist_ok=True)
    if RAW.exists():
        shutil.rmtree(RAW)
    subprocess.run(["git", "clone", "--depth", "1", "--filter=blob:none", "--sparse", ORG_REPO_URL, str(RAW)], check=True)
    subprocess.run(["git", "-C", str(RAW), "sparse-checkout", "set", *SPARSE_PATHS], check=True)
    print(f"cloned organizer data into {RAW}")


def fetch_stip() -> None:
    if STIP_FILE.exists():
        print(f"STIP already present at {STIP_FILE}")
        return
    STIP_FILE.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(STIP_URL, headers={"User-Agent": "followthrough-hackathon/0.1"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        STIP_FILE.write_bytes(resp.read())
    print(f"downloaded STIP to {STIP_FILE}")


def main() -> None:
    fetch_org_data()
    fetch_stip()
    from followthrough.photos import main as fetch_photos
    fetch_photos()


if __name__ == "__main__":
    main()
