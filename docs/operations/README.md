# Operations

Design specifications for running Mell on its host. Each of them defines targets and rules; step-by-step commands go into the runbook when Phase 3 makes them real.

| Document | Covers | Decision |
| --- | --- | --- |
| [data-lifecycle.md](data-lifecycle.md) | Retention, deletion, encrypted backups, restore tests, legal frame | [ADR 0025](../adr/0025-data-lifecycle-backup-and-deletion.md) |
| [secrets.md](secrets.md) | Secret storage, inventory, rotation, leak response | [ADR 0026](../adr/0026-secrets-management.md) |
| [releases.md](releases.md) | Versioning, signed releases, host updates, component upgrades | [ADR 0027](../adr/0027-releases-and-updates.md) |
| [observability.md](observability.md) | Logs, traces, metrics, health endpoints, alerts | PLAN.md 6.9 |

Evaluation sets are specified in [../testing/evaluation.md](../testing/evaluation.md).
