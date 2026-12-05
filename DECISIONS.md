# Decisions

## 2026-12-05: Claude client and Python version

- One module, `followthrough/llm.py`, is the only way the repo calls Claude: official `anthropic` SDK, structured JSON output, prompt caching, a disk cache in `data/cache/llm/` and a per-call cost log.
- `anthropic` needs Python 3.10+, while the pipeline supports 3.9. We kept `requires-python = ">=3.9"` and added `anthropic` with the marker `python_version >= '3.10'`. `llm.py` imports the SDK lazily and returns `None` without it, so a 3.9 venv still builds the dataset and passes the tests. The documented venv is now 3.12.
- Default model: Haiku 5.5 at low effort (bench on Dec 5: 3 to 5 s, about $0.0005 per call, caught the B-16-061 Immediate case with verbatim quotes). Sonnet 5.5 is the documented option for judgment calls (about 3 s, $0.007 per call).
- The client pins `https://api.anthropic.com` and passes the key explicitly, because agent shells set `ANTHROPIC_BASE_URL` / `ANTHROPIC_AUTH_TOKEN`.

## 2026-12-05: pypdf below 7

- pypdf 7.2.0 (installable on Python 3.10+) extracts the report headers differently, and `parse_report` returns no structure number. Pinned `pypdf>=4.0,<7`; 6.x passes the parser tests on 3.12.
