# Work Breakdown: Phase 0 to Phase 2 (v0.1)

How v0.1 is split into work packages that several contributors or coding agents can take in parallel. Scope and exit criteria come from PLAN.md 15; this page adds order, ownership and handover rules. Later phases are broken down when their phase-entry review starts (section 5).

## 1. Streams and roles

Roles come from agent-playbook (README, *Playbook*).

| Stream | Role | Owns |
| --- | --- | --- |
| Platform | `devops-cloud` | Repository, CI, Docker on loopback, host setup, backups |
| Backend core | `backend` | NestJS modules, contracts, database, turn pipeline |
| AI | `backend` | Provider registry, data tiers, model ports, evaluation harness |
| Security | `qa-security`, `security-reviewer` | Permission Engine, taint, approvals, security tests |
| UI | `frontend` | Svelte UI, streaming rendering, Memory Center |
| Docs | `technical-writer` | Runbook, OpenAPI review, changelog |
| Decisions | `decision-maker` | ADR approval, phase gates |

Every pull request is reviewed by `code-reviewer`. Pull requests that touch policy, taint, approvals, secrets or networking are also reviewed by `security-reviewer`.

## 2. Work packages

Each package is one or more pull requests under 400 changed lines, with its own acceptance criteria. Ids are stable and are used in issue titles.

### Phase 0 — Foundation

| Id | Package | Depends on | Acceptance |
| --- | --- | --- | --- |
| P0-01 | Validation spikes S1–S10 ([spikes.md](../testing/spikes.md)) | — | One report per spike; ADRs for any changed decision |
| P0-02 | Monorepo skeleton: pnpm workspaces, `.npmrc` supply-chain settings, TypeScript strict, lint, format | — | `pnpm install --frozen-lockfile` with scripts off; CI green |
| P0-03 | CI: build, unit tests, dependency-cruiser rules, audit, secret scanning, SHA-pinned actions | P0-02 | Failing rule blocks merge |
| P0-04 | `infrastructure/docker-compose.yml`: PostgreSQL + pgvector, Ollama, ports on `127.0.0.1` only; Drizzle baseline migration | P0-02 | Binding self-check passes; a non-loopback bind fails it |
| P0-05 | Backend shell: NestJS, config, pino with redaction, OpenTelemetry, `/api/health`, `/api/ready` | P0-02 | Redaction test (SEC-22 part) passes |
| P0-06 | Secret store port with the library chosen in S5 | P0-01 (S5), P0-05 | Canary self-test; degraded mode on locked store |
| P0-07 | Host setup document and backup job (restic, timer, retention) | P0-04 | Snapshot created; `restic check` clean |
| P0-08 | `packages/contracts` with Zod and OpenAPI generation | P0-02 | Generated spec validates; conventions in [api/conventions.md](../api/conventions.md) followed |
| P0-09 | Authentication: launch token, session cookie, CSRF, origin checks | P0-05 | SEC-03 passes; unauthenticated request rejected |

### Phase 1 — Chat and providers

| Id | Package | Depends on | Acceptance |
| --- | --- | --- | --- |
| P1-01 | Schema and migrations: users, profiles, conversations, turns, messages, ai_providers, ai_models, model_usage_logs | P0-04, P0-08 | Up and down migrations tested in CI |
| P1-02 | Turn pipeline stages 1–7 with correlation, idempotency, cancellation, timeouts | P1-01 | REL-01 passes; cancellation test passes |
| P1-03 | AI module: ports, Ollama adapter, provider registry, data tiers in context assembly | P1-01 | SEC-18 passes; provider switch needs no code change |
| P1-04 | SSE streaming per the event catalogue | P1-02 | Contract tests against generated schema |
| P1-06 | UI: conversation list, streaming chat (PLAN.md 16.0), model picker with tiers | P1-04, P0-09 | Rendering budget met on a long answer |
| P1-07 | Evaluation harness and `chat-tr`, `tools`, `routing` sets | P0-01 | Nightly run recorded in `docs/benchmarks/` |

### Phase 2 — Memory, tools and policy

| Id | Package | Depends on | Acceptance |
| --- | --- | --- | --- |
| P2-01 | Memory schema, scopes, explicit writes, supersede, hard delete | P1-01 | Memory set; deleted-entry leakage = 0 |
| P2-02 | Retrieval: embeddings (from S4), Turkish full-text search, hybrid RRF | P2-01 | Recall@5 ≥ 0.90 |
| P2-03 | Device MCP server (stdio): `filesystem.list`, `filesystem.read`, `system.status`; pinning | P0-01 (S8) | SEC-06, SEC-07, SEC-08 pass |
| P2-04 | Permission Engine: classes, scopes, taint, trifecta rule | P2-03 | SEC-01, SEC-02 pass; injection set green |
| P2-05 | Approvals with binding and single use; approval UI per PLAN.md 9.12 | P2-04 | SEC-04, SEC-05, SEC-20 pass |
| P2-06 | Activity log (content-free), Activity view | P2-04 | No content in rows (test) |
| P2-07 | Memory Center UI: view, edit, export, delete | P2-01 | Journeys J2 and J3 pass end to end |
| P2-08 | Backup restore test (monthly job) and SEC-21 | P0-07, P2-01 | Restored scratch database passes |
| P2-09 | Phase 2 gate review | All above | Every exit criterion in PLAN.md 15 met, with evidence linked ([review](phase-2-gate.md)) |

## 3. Order and parallel work

```mermaid
flowchart LR
    S["P0-01 Spikes"] --> SEC6["P0-06 Secrets"]
    SK["P0-02 Skeleton"] --> CI["P0-03 CI"]
    SK --> DC["P0-04 Docker"]
    SK --> BE["P0-05 Backend shell"]
    SK --> CT["P0-08 Contracts"]
    BE --> SEC6
    DC --> BK["P0-07 Backup"]
    DC --> DB["P1-01 Schema"]
    CT --> DB
    DB --> TP["P1-02 Turn pipeline"]
    DB --> AI["P1-03 AI + tiers"]
    TP --> SSE["P1-04 SSE"]
    BE --> AUTH["P0-09 Auth"]
    SSE --> UI["P1-06 UI"]
    AUTH --> UI
    S --> EV["P1-07 Eval harness"]
    DB --> MEM["P2-01 Memory"]
    MEM --> RET["P2-02 Retrieval"]
    S --> MCP["P2-03 MCP server"]
    MCP --> PE["P2-04 Permission Engine"]
    PE --> APR["P2-05 Approvals"]
    PE --> ACT["P2-06 Activity"]
    MEM --> MC["P2-07 Memory Center"]
    BK --> RT["P2-08 Restore test"]
    MEM --> RT
```

P0-01 and P0-02 start on day one. P0-03, P0-04, P0-05 and P0-08 start in parallel as soon as the skeleton exists.

## 4. Rules for every package

- Branch per package; Conventional Commits; squash merge; nothing pushed to `main` directly.
- The pull request body follows the template: risk, what must not be touched, test evidence and rollback.
- Docs change in the same pull request: plan, OpenAPI, runbook, journeys and the changelog.
- Every new tool declares its action class and `structured-only` flag (PLAN.md 19, rule 4).
- A package that discovers a wrong assumption stops and raises an ADR rather than working around the plan.

## 5. Phase-entry review

Decisions for later phases were made before any code existed. Before a phase starts, the `decision-maker` runs a short review:

1. Re-read the ADRs and plan sections the phase depends on (Phase 3: ADRs 0013, 0020, 0027; Phase 4: ADRs 0014, 0015, 0019, 0021–0024; Phase 6: ADRs 0016–0018).
2. Check them against spike results, benchmarks and what earlier phases learned.
3. Supersede any decision that no longer holds with a new ADR; accepted ADRs are not edited.
4. Break the phase into work packages in this document.
5. Record the review as a short note in the phase's first pull request.
