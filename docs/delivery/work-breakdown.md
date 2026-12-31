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

### Phase 3 — Desktop Shell and Host Control

Started under ADR 0029 before the host exists. `portable` packages are finished now; `host` packages are built against their interfaces with fakes and contract tests and count as done only after they pass on the Kubuntu host. Entry review: [phase-3-entry-review.md](phase-3-entry-review.md).

| Id | Package | Tag | Depends on | Acceptance |
| --- | --- | --- | --- | --- |
| P3-01 | Phase-entry review and this breakdown | portable | P2-09 (development gate) | Review recorded; ADRs 0013, 0020, 0027 re-read |
| P3-02 | Capability packs: `capabilities` table, pack manifest (tools, action class, structured-only), per-pack pre-approval in the Permission Engine; disabling a pack removes its tools at once | portable | P2-04 | SEC-12 passes; a disabled pack's tool is refused in the same turn |
| P3-03 | Tool server health: an MCP server crash gives a clear status and a restart with backoff | portable | P2-03 | Exit criterion "an MCP server crash produces a clear status and a restart" passes against a fake server |
| P3-04 | Apps and URLs pack: launch applications from their `.desktop` entries, open URLs (Launch class); adapter interface plus a Linux adapter | portable logic, host adapter | P3-02 | "IntelliJ'de projeyi aç" resolves to the right entry in a contract test; runs on the host |
| P3-05 | System controls pack: volume, mute, media keys, brightness (Control class) through PipeWire (`wpctl`) and D-Bus | host | P3-02 | "sesi yarıya indir" sets 50% on the host; contract tests with a fake adapter |
| P3-06 | Window control through KWin scripting over D-Bus (ADR 0020) | host | P3-02, S9 | Focus, move and list windows on Plasma Wayland |
| P3-07 | Spike S10: Turkish STT and TTS engines on the GPU | portable | — | Report with word error rate and latency; engine pair chosen |
| P3-08 | Push-to-talk voice loop v0: hotkey, whole-utterance STT, normal turn, TTS of the reply; microphone state always visible; a spoken request needing approval shows the approval on screen | portable core, host audio | P3-07 | Loop passes with recorded audio files; live microphone on the host |
| P3-09 | Tauri 2 shell around the UI: launch-token sign-in, tray, global hotkey, NVIDIA environment (ADR 0020) | portable build, host verify | — | App builds and runs; S6 passes on the host |
| P3-10 | Signed releases: CI builds AppImage and `.deb`, SHA256SUMS, SBOM, attestation; in-app update with pre-update snapshot, migration check and rollback (ADR 0027) | portable pipeline, host install | P3-09 | A test release installs and updates on the host; downgrade refused |
| P3-11 | Phase 3 gate review | portable | All above | Every exit criterion in PLAN.md 15 met, host items checked on the host |

### Phase 4 — Capabilities, Delegation, Assisted Memory and Routing

Started under ADR 0029. Entry review: [phase-4-entry-review.md](phase-4-entry-review.md).

| Id | Package | Tag | Depends on | Acceptance |
| --- | --- | --- | --- | --- |
| P4-01 | Phase-entry review and this breakdown | portable | Phase 3 portable packages | Review recorded; ADRs 0014, 0015, 0019, 0021–0024 re-read |
| P4-02 | Media pack: Spotify (app and `spotify:` links), YouTube search and video links (Launch); OS media controls through MPRIS (Control) | portable links, host controls | P3-04 | "Spotify'da müzik aç" and "şu YouTube videosunu aç" end to end; play/pause on the host |
| P4-03 | Profiles: packs, allowed folders and repositories per profile; `work` enabled with its defaults (cloud off, delegation by consent, no commits) | portable | P3-02 | A `work` turn never sees `personal` memory, packs or folders (test) |
| P4-04 | Browser server `mcp-browser`: dedicated Chromium profile through Playwright, site allow-list per profile, `browser.open`, `browser.read` (taints), same-origin `browser.navigate` | portable (WSLg), host verify | P4-03 | Allow-list enforced; read taints; cross-origin navigation refused |
| P4-05 | Spike S3: local planner on 30 multi-step requests | portable | — | Report; planner model chosen |
| P4-06 | Task plans: privileged planner, frozen plan, code executor with provenance labels, one approval for Write and Delegate steps (ADR 0023, 0024) | portable | P4-05 | Content read during a plan never reaches the planner and cannot add steps (injection set) |
| P4-07 | Quarantined reader: no tools, no memory, schema-checked output that stays untrusted | portable | P4-06 | Typed output only reaches re-planning; raw text never does |
| P4-08 | Write-class tools with approval: `filesystem.write` inside the roots, with the exact target in the binding | portable | P2-05 | SEC-04 style binding test for writes |
| P4-09 | Delegation: spike S7, `CodingAgentPort` with Claude Agent SDK and Codex adapters, fresh worktree, sandbox (OD-9), isolated mode in tainted plans; output is a diff | portable (WSL sandbox), host verify | P4-06 | Agent cannot push or read outside its worktree (verified); tainted plan runs isolated |
| P4-10 | Assisted memory: automatic candidate extraction into the review queue; episodic and procedural memory | portable | P2-07 | Candidates never used before confirmation; J2/J3 still pass |
| P4-11 | Routing: rule-based model choice per turn; per-turn tool selection (PLAN 9.8) | portable | P4-06 | Routing set passes; tool count per turn bounded |
| P4-12 | Phase 4 gate review, injection set extended to plans | portable | All above | Every exit criterion in PLAN.md 15 met, host items on the host |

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
