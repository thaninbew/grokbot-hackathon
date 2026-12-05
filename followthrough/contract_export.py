"""Export the data contract (followthrough/models.py) as JSON Schema and TypeScript.

Run after changing models.py:
    python -m followthrough.contract_export

Writes:
    contract/followthrough.schema.json   (JSON Schema 2020-12, one $def per object)
    contract/types.ts                    (TypeScript interfaces, for a JS/TS front end)
"""

from __future__ import annotations

import inspect
import json
from dataclasses import MISSING, fields, is_dataclass
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Union, get_args, get_origin, get_type_hints

from followthrough import models

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "contract"


def contract_types():
    """All dataclasses and enums defined in models.py, in file order."""
    members = [
        obj for _, obj in inspect.getmembers(models)
        if inspect.isclass(obj) and obj.__module__ == models.__name__ and (is_dataclass(obj) or issubclass(obj, Enum))
    ]
    return sorted(members, key=lambda c: inspect.getsourcelines(c)[1])


def _is_required(f) -> bool:
    return f.default is MISSING and f.default_factory is MISSING  # type: ignore[misc]


# ----------------------------- JSON Schema ---------------------------------


def _schema_for(tp: Any) -> Dict[str, Any]:
    origin, args = get_origin(tp), get_args(tp)
    if origin is Union:
        return {"anyOf": [_schema_for(a) for a in args]}
    if tp is type(None):
        return {"type": "null"}
    if origin in (list, List):
        return {"type": "array", "items": _schema_for(args[0]) if args else {}}
    if origin in (dict, Dict):
        return {"type": "object", "additionalProperties": _schema_for(args[1]) if args else {}}
    if isinstance(tp, type) and (is_dataclass(tp) or issubclass(tp, Enum)):
        return {"$ref": f"#/$defs/{tp.__name__}"}
    return {str: {"type": "string"}, int: {"type": "integer"}, float: {"type": "number"},
            bool: {"type": "boolean"}}.get(tp, {})


def build_schema() -> Dict[str, Any]:
    defs: Dict[str, Any] = {}
    for cls in contract_types():
        if issubclass(cls, Enum):
            defs[cls.__name__] = {"type": "string", "enum": [m.value for m in cls]}
            continue
        hints = get_type_hints(cls)
        props = {f.name: _schema_for(hints[f.name]) for f in fields(cls)}
        doc = (cls.__doc__ or "").strip()
        defs[cls.__name__] = {
            "type": "object",
            **({"description": doc} if doc else {}),
            "properties": props,
            "required": [f.name for f in fields(cls) if _is_required(f)],
            "additionalProperties": True,
        }
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": "followthrough.schema.json",
        "title": f"Follow-Through data contract v{models.CONTRACT_VERSION}",
        "$ref": "#/$defs/Dataset",
        "$defs": defs,
    }


# ----------------------------- TypeScript ----------------------------------


def _ts_for(tp: Any) -> str:
    origin, args = get_origin(tp), get_args(tp)
    if origin is Union:
        return " | ".join(_ts_for(a) for a in args)
    if tp is type(None):
        return "null"
    if origin in (list, List):
        return f"Array<{_ts_for(args[0]) if args else 'unknown'}>"
    if origin in (dict, Dict):
        return f"Record<string, {_ts_for(args[1]) if args else 'unknown'}>"
    if isinstance(tp, type) and (is_dataclass(tp) or issubclass(tp, Enum)):
        return tp.__name__
    return {str: "string", int: "number", float: "number", bool: "boolean"}.get(tp, "unknown")


def build_typescript() -> str:
    lines = [
        "// AUTO-GENERATED from followthrough/models.py by `python -m followthrough.contract_export`.",
        "// Do not edit by hand. Change models.py and re-run the export.",
        f'export const CONTRACT_VERSION = "{models.CONTRACT_VERSION}";',
        "",
    ]
    for cls in contract_types():
        if issubclass(cls, Enum):
            values = " | ".join(json.dumps(m.value) for m in cls)
            lines.append(f"export type {cls.__name__} = {values};\n")
            continue
        hints = get_type_hints(cls)
        lines.append(f"export interface {cls.__name__} {{")
        for f in fields(cls):
            opt = "" if _is_required(f) else "?"
            lines.append(f"  {f.name}{opt}: {_ts_for(hints[f.name])};")
        lines.append("}\n")
    return "\n".join(lines)


def main() -> None:
    OUT_DIR.mkdir(exist_ok=True)
    (OUT_DIR / "followthrough.schema.json").write_text(json.dumps(build_schema(), indent=2) + "\n", encoding="utf-8")
    (OUT_DIR / "types.ts").write_text(build_typescript(), encoding="utf-8")
    print(f"wrote {OUT_DIR / 'followthrough.schema.json'} and {OUT_DIR / 'types.ts'} (contract v{models.CONTRACT_VERSION})")
    # Keep the Next.js app in web/ in sync: same types, plus the fixtures, inside its project root.
    web_lib = ROOT / "web" / "lib"
    if web_lib.is_dir():
        (web_lib / "contract.ts").write_text(build_typescript(), encoding="utf-8")
        fixtures_src = ROOT / "data" / "fixtures"
        fixtures_dst = web_lib / "fixtures"
        fixtures_dst.mkdir(exist_ok=True)
        copied = []
        for src in sorted(fixtures_src.glob("*.json")):
            (fixtures_dst / src.name).write_text(src.read_text(encoding="utf-8"), encoding="utf-8")
            copied.append(src.name)
        print(f"synced web/lib/contract.ts and web/lib/fixtures/ ({', '.join(copied) or 'no fixtures'})")


if __name__ == "__main__":
    main()
