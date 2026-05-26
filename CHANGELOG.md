# Changelog

## v0.1.0 — 2026-05-26

- Initial release: diff two A2A AgentCard documents and classify the changes.
- 24 change reasons across agent/capabilities/refusal_taxonomy/evaluations/deployment/safety_posture.
- Breaking-change flag: autonomy escalation, memory escalation, tool/model/refusal-category removal, max-context-tokens decrease, and `incident_response_uri` removal.
- Library API: `diffAgentCards(previous, next, opts)`, plus `toMarkdown(diff)` and `toSummary(diff)` formatters.
- CLI (`agent-card-diff <prev.json> <next.json>`) with `--format json|markdown|summary`, `--strict`, `--out FILE`. Exit code 1 on breaking change.
- Lane #4 A2A: the agent-cards counterpart to `mcp-tools-diff`.
- Node 20/22 CI (lint, typecheck, coverage, build, demo, `npm audit`), AGPL-3.0-or-later, Dependabot.
