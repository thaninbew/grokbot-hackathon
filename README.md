# Grok Bot Hackathon: Bridges

Bridges track of the [Grok Bot Hackathon: Massachusetts Infrastructure](https://github.com/Enlaye/Grokathon) (Dec 5, 2026).

An agent that helps bridge maintenance managers prioritize urgent issues: it compares new inspection reports against previous ones, sorts findings into priority tiers, and maps bridge risk alongside weather and flood data, with an engineer approving every action.

Data: the organizers' public and simulated dataset in [Enlaye/Grokathon](https://github.com/Enlaye/Grokathon/tree/main/data/bridges). Simulated records are not real bridge conditions.

## Working on it

- Build plan: [`PROMPT.md`](PROMPT.md)
- Shared data contract: [`followthrough/models.py`](followthrough/models.py), explained in [`docs/CONTRACT.md`](docs/CONTRACT.md). An example bridge is in [`data/fixtures/B-16-061.json`](data/fixtures/B-16-061.json).
- Tests: `python -m unittest discover tests -v`
