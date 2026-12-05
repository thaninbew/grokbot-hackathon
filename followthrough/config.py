"""Paths and constants shared by the pipeline."""

from __future__ import annotations

import os
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "grokathon"  # sparse clone of Enlaye/Grokathon
BRIDGES_DIR = RAW / "data" / "bridges"
DOCS_DIR = BRIDGES_DIR / "docs"
CURRENT_DIR = DOCS_DIR / "SIMULATED_inspection_reports"
PRIOR_DIR = DOCS_DIR / "SIMULATED_inspection_reports_prior"
SCANNED_DIR = DOCS_DIR / "SIMULATED_scanned"
STIP_FILE = ROOT / "data" / "external" / "stip" / "stip_investments_ffy2026-2030_rev10.xlsx"
STIP_URL = "https://www.mass.gov/doc/ffy-2026-2030-stip-investments-report-highway-as-of-832026/download"
RULES_FILE = ROOT / "config" / "rules.json"
PROCESSED = ROOT / "data" / "processed"
WEB_PUBLIC = ROOT / "web" / "public"

ORG_REPO_URL = "https://github.com/Enlaye/Grokathon"
ORG_PREFIX = "data/bridges"  # SourceRef.file paths are relative to the organizer repo root


def today() -> date:
    """Pipeline 'today'. Override with FT_TODAY=YYYY-MM-DD for demos."""
    value = os.environ.get("FT_TODAY")
    return date.fromisoformat(value) if value else date.today()


def org_path(path: Path) -> str:
    """Absolute path inside the sparse clone -> path relative to the organizer repo root."""
    return path.resolve().relative_to(RAW.resolve()).as_posix()
