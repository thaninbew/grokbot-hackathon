"""The one way this repo calls Claude. See "Calling Claude" in CLAUDE.md."""

from __future__ import annotations

import hashlib
import json
import os
import time
from pathlib import Path
from typing import Any, Dict, Optional

from .config import ROOT

ENV_FILE = ROOT / ".env"
CACHE_DIR = ROOT / "data" / "cache" / "llm"
API_URL = "https://api.anthropic.com"

BULK_MODEL = "claude-haiku-5-5"
JUDGMENT_MODEL = "claude-sonnet-5-5"
DEFAULT_EFFORT = "low"
MAX_TOKENS = 64000

# USD per million tokens: input, output, cache read. Cache writes (5 min) bill 1.25x input.
# Source: claude-api skill model table, cached 2026-11-03.
PRICES = {
    "claude-haiku-5-5": (0.10, 0.50, 0.01),
    "claude-sonnet-5-5": (2.00, 10.00, 0.10),
}
HAIKU_LONG_PROMPT = 100_000  # Haiku 5.5 bills $0.50 / $2.50 above this many input tokens
HAIKU_LONG_PRICES = (0.50, 2.50, 0.05)


def _dotenv(path: Path) -> Dict[str, str]:
    if not path.is_file():
        return {}
    out: Dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        out[key.strip().removeprefix("export ").strip()] = value.strip().strip("'\"")
    return out


def _setting(name: str) -> Optional[str]:
    return os.environ.get(name) or _dotenv(ENV_FILE).get(name) or None


def default_model() -> str:
    """Model ask_claude uses when none is passed: LLM_MODEL, else Haiku 5.5. Stamp drafts with f"llm:{model}"."""
    return _setting("LLM_MODEL") or BULK_MODEL


def default_effort() -> str:
    return _setting("LLM_EFFORT") or DEFAULT_EFFORT


def cost_usd(model: str, usage: Dict[str, int]) -> Optional[float]:
    if model not in PRICES:
        return None
    inp = usage.get("input_tokens", 0)
    write = usage.get("cache_creation_input_tokens", 0)
    read = usage.get("cache_read_input_tokens", 0)
    price_in, price_out, price_read = PRICES[model]
    if model == BULK_MODEL and inp + write + read > HAIKU_LONG_PROMPT:
        price_in, price_out, price_read = HAIKU_LONG_PRICES
    total = inp * price_in + write * price_in * 1.25 + read * price_read + usage.get("output_tokens", 0) * price_out
    return round(total / 1e6, 6)


_LAST_CALL: Dict[str, Any] = {}


def last_call() -> Dict[str, Any]:
    """The calls.jsonl record of the most recent ask_claude in this process (read by audit.py)."""
    return dict(_LAST_CALL)


def _log(record: Dict[str, Any]) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    record = {"ts": time.strftime("%Y-%m-%dT%H:%M:%S%z"), **record}
    _LAST_CALL.clear()
    _LAST_CALL.update(record)
    with (CACHE_DIR / "calls.jsonl").open("a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")


def ask_claude(
    system: str,
    user: str,
    schema: Dict[str, Any],
    model: Optional[str] = None,
    effort: Optional[str] = None,
    use_cache: bool = True,
) -> Optional[Dict[str, Any]]:
    """Ask Claude for JSON matching `schema`. Returns the parsed object, or None when there is no answer.

    None means: no ANTHROPIC_API_KEY, `anthropic` not installed (needs Python 3.10+), an API error,
    a refusal, or a truncated reply. Show "not in the data"; never fill in a value the model did not return.
    """
    model = model or default_model()
    effort = effort or default_effort()
    payload = json.dumps([model, effort, system, user, schema], sort_keys=True, ensure_ascii=False)
    key = hashlib.sha256(payload.encode("utf-8")).hexdigest()
    cached = CACHE_DIR / f"{key}.json"
    base = {"model": model, "effort": effort, "key": key[:16]}

    if use_cache and cached.is_file():
        _log({**base, "outcome": "cache_hit", "cost_usd": 0.0, "seconds": 0.0})
        return json.loads(cached.read_text(encoding="utf-8"))

    api_key = _setting("ANTHROPIC_API_KEY")
    if not api_key:
        _log({**base, "outcome": "no_api_key"})
        return None
    try:
        import anthropic
    except ImportError:
        _log({**base, "outcome": "sdk_missing"})
        return None

    # Pin the endpoint and key: ANTHROPIC_BASE_URL / ANTHROPIC_AUTH_TOKEN in agent shells would otherwise redirect the SDK.
    client = anthropic.Anthropic(api_key=api_key, auth_token=None, base_url=API_URL, max_retries=3)
    started = time.monotonic()
    try:
        with client.messages.stream(
            model=model,
            max_tokens=MAX_TOKENS,
            thinking={"type": "adaptive"},
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
            messages=[{"role": "user", "content": user}],
        ) as stream:
            msg = stream.get_final_message()
    except anthropic.AuthenticationError:
        outcome = "auth_error"
    except anthropic.PermissionDeniedError:
        outcome = "permission_error"
    except anthropic.NotFoundError:
        outcome = "model_not_found"
    except anthropic.BadRequestError as e:
        outcome = f"bad_request: {e.message[:200]}"
    except anthropic.RateLimitError:
        outcome = "rate_limited"
    except anthropic.APIStatusError as e:
        outcome = f"api_error_{e.status_code}"
    except anthropic.APIConnectionError:
        outcome = "connection_error"
    else:
        outcome = ""
    seconds = round(time.monotonic() - started, 2)
    if outcome:
        _log({**base, "outcome": outcome, "seconds": seconds})
        return None

    usage = {
        k: getattr(msg.usage, k, 0) or 0
        for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
    }
    record = {**base, "seconds": seconds, "stop_reason": msg.stop_reason, **usage, "cost_usd": cost_usd(model, usage)}
    if msg.stop_reason != "end_turn":
        _log({**record, "outcome": "no_answer"})
        return None
    text = "".join(b.text for b in msg.content if b.type == "text")
    try:
        result = json.loads(text)
    except json.JSONDecodeError:
        _log({**record, "outcome": "invalid_json"})
        return None
    if not isinstance(result, dict):
        _log({**record, "outcome": "invalid_json"})
        return None
    _log({**record, "outcome": "ok"})
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result
