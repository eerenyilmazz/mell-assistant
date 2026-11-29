# Documentation

Index of MELL's documentation, organised by what the reader needs ([Diátaxis](https://diataxis.fr/)): learn, do a task, look up a fact, or understand why.

| Need | Type | Documents |
| --- | --- | --- |
| Understand what MELL is and why it is designed this way | Explanation | [`PLAN.md`](PLAN.md) — scope, prior art, architecture, security model, memory design, phases |
| Look up a decision and its rationale | Reference | [`adr/`](adr/) — Architecture Decision Records |
| Look up a term | Reference | [`GLOSSARY.md`](GLOSSARY.md) |
| Understand how Mell is operated: data lifecycle, secrets, releases, observability | Explanation | [`operations/`](operations/README.md) |
| Look up the evaluation sets and how they are graded | Reference | [`testing/evaluation.md`](testing/evaluation.md) |
| See how Mell is used day to day and how each journey fails safely | Explanation | [`product/user-journeys.md`](product/user-journeys.md) |
| Look up API rules: errors, pagination, idempotency, SSE events | Reference | [`api/conventions.md`](api/conventions.md) |
| See which assumptions are tested before coding, and how | Reference | [`testing/spikes.md`](testing/spikes.md) |
| Pick up a work package for Phases 0–2 | How-to | [`delivery/work-breakdown.md`](delivery/work-breakdown.md) |
| Understand threats and how each is mitigated and tested | Explanation | [`security/threat-model.md`](security/threat-model.md) |
| Contribute a change | How-to | [`../CONTRIBUTING.md`](../CONTRIBUTING.md) |
| Work in the repo as a coding agent | How-to | [`../AGENTS.md`](../AGENTS.md) |
| Report a vulnerability | How-to | [`../SECURITY.md`](../SECURITY.md) |
| Run MELL locally | Tutorial | Added in Phase 0 |

## Planned documents

Written when their phase begins, not before, so they describe real behaviour:

| Document | Phase | Content |
| --- | --- | --- |
| `api/openapi.yaml` | 1 | Generated from the Zod contracts, following `api/conventions.md` |
| `benchmarks/` | 1–2 | Measured model, embedding and latency results |
| `runbook.md` | 3 | Commands for start, stop, update, backup and restore, following the specifications in `operations/` |
| `voice.md` | 5 | Measured voice pipeline and provider decision |

## Conventions

- English; Markdown; diagrams in Mermaid.
- One fact in one place: other documents link to the plan or an ADR instead of restating it.
- Project-wide rules come from [agent-playbook](https://github.com/eerenyilmazz/agent-playbook) and are not copied here.
