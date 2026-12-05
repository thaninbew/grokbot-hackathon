"""Small NBI helpers shared by every module (stdlib only)."""

from __future__ import annotations

from typing import Optional

# Report component names (as printed in the DEFICIENCY SUMMARY) -> Ratings field.
COMPONENT_TO_RATING_FIELD = {
    "DECK": "deck",
    "SUPER": "superstructure",
    "SUB": "substructure",
    "CHANNEL": "channel",
    "CULVERT": "culvert",
}

# NBI item 22 owner codes (FHWA Recording and Coding Guide).
OWNER_NAMES = {
    "01": "State Highway Agency",
    "02": "County Highway Agency",
    "03": "Town or Township Highway Agency",
    "04": "City or Municipal Highway Agency",
    "11": "State Park, Forest, or Reservation Agency",
    "21": "Other State Agencies",
    "25": "Other Local Agencies",
    "26": "Private (other than railroad)",
    "27": "Railroad",
    "31": "State Toll Authority",
    "32": "Local Toll Authority",
}

DISTRICT_NAMES = {"01": "District 1 (Western MA)", "06": "District 6 (Greater Boston)"}


def bdept_from_structure_number(structure_number: str) -> str:
    """'B160614RMDOTNBI' -> 'B-16-061' (BR. DEPT. NO. as printed on reports)."""
    s = structure_number.strip()
    return f"{s[0]}-{s[1:3]}-{s[3:6]}"


def bin_from_structure_number(structure_number: str) -> str:
    """'B160614RMDOTNBI' -> '4RM'."""
    return structure_number.strip()[6:9]


def nbi_coord(raw: Optional[str], longitude: bool) -> Optional[float]:
    """Decode NBI items 16/17, which are packed degrees-minutes-seconds, not decimals.

    LAT_016  '42212817'  -> 42 deg 21' 28.17"  ->  42.357825
    LONG_017 '071092850' -> 71 deg 09' 28.50"  -> -71.157917 (west is negative)
    Returns None for blanks or zeros.
    """
    if raw is None:
        return None
    digits = str(raw).strip()
    if not digits.isdigit() or int(digits) == 0:
        return None
    width = 9 if longitude else 8
    digits = digits.zfill(width)
    deg_len = 3 if longitude else 2
    deg = int(digits[:deg_len])
    minutes = int(digits[deg_len:deg_len + 2])
    seconds = int(digits[deg_len + 2:]) / 100.0
    value = deg + minutes / 60.0 + seconds / 3600.0
    return round(-value if longitude else value, 6)
