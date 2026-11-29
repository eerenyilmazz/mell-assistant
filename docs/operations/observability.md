# Observability: Logs, Traces, Metrics, Health and Alerts

Design specification extending PLAN.md 6.9. Everything stays on the host: no third-party telemetry or error-reporting service in v0.x.

## 1. Two separate records

| Record | Purpose | Audience | Store | Content |
| --- | --- | --- | --- | --- |
| Activity log | What Mell did and why: approvals, tool calls, memory changes | The user, in the UI | `activity_logs` (append-only) | Content-free: ids, classes, scopes, hashes |
| Operational logs and traces | Why something was slow or failed | The developer | journald, optional local trace backend | Content-free |

Message text, memory text, file and page content, prompts and model output are **never** written to either record. When it helps debugging, logs record the size and the hash.

## 2. Logs

- pino writes JSON to stdout, and the systemd user service sends it to journald. Retention is 14 days.
- Each entry has these fields:
  - `time`, `level`, `msg`
  - `service`, `version`
  - `correlationId`, `turnId`, `profileId`, `stage`
  - `durationMs`, `errorCode`
- Levels: `error` (needs action), `warn` (degraded), `info` (lifecycle), `debug` (off by default).
- Secrets and content fields are redacted by key, as listed in [secrets.md](secrets.md). A unit test plants a secret and a message and checks that neither appears in the output.

## 3. Traces

OpenTelemetry spans cover a turn and its parts:

```text
turn
├── intake
├── context.build ── memory.retrieve
├── plan (Phase 4) ── planner.generate
├── step[n] ── policy.evaluate ── approval.wait ── mcp.call | model.call | quarantine.read | delegate.run
├── respond.stream
└── record
```

- Attributes: model id, provider, data tier, token counts, tool name, action class, taint, decision. Never content.
- The exporter is off by default. For development it sends OTLP to a local Jaeger container bound to `127.0.0.1`.

## 4. Metrics

| Metric | Why | Shown in |
| --- | --- | --- |
| TTFT, tokens/s, turn latency per stage | Performance budgets (PLAN.md 11.2, 14.4) | Health page |
| Tool-call validity rate, tool errors | Model quality (PLAN.md 7.4) | Health page |
| Approvals per day, share approved, time to decide | Approval fatigue (PLAN.md 9.12) | Activity |
| Spend per provider vs cap | Cost control (PLAN.md 12.7) | Settings, health |
| Newest backup age, last restore test result | Data safety ([data-lifecycle.md](data-lifecycle.md)) | Health page |
| VRAM, RAM, disk usage | Capacity | Health page |
| MCP server restarts, browser and agent failures | Reliability | Health page |

Metrics use OpenTelemetry instruments, are kept in process with a 7-day rolling window, and are rendered by the UI.

## 5. Health

| Endpoint | Meaning |
| --- | --- |
| `GET /api/health` | Process is alive |
| `GET /api/ready` | Database, Ollama, Secret Service canary, MCP server and migrations are all ready; returns the reason when not |

The startup self-checks are the network binding check (PLAN.md 12.1) and the secret canary ([secrets.md](secrets.md)). A failed self-check means not ready, never "run anyway".

## 6. Alerts

Alerts go to a desktop notification and, if enabled, Telegram. A Telegram alert carries only a title and never content (ADR 0018).

| Condition | Severity |
| --- | --- |
| Backup failed, or newest snapshot older than 36 hours | High |
| Monthly restore test failed | High |
| Network binding self-check failed | High |
| Secret store locked at startup (degraded mode) | Medium |
| Spend at 80% of a cap; cap reached | Medium; High |
| MCP server restart loop (3 within 5 minutes) | Medium |
| Disk usage above 85% | Medium |
| Update rolled back | Medium |

Alerts are de-duplicated per condition for 6 hours.
