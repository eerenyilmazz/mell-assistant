<p align="center">
  <img src="docs/assets/banner.svg" alt="Mell, personal AI assistant: remembers responsibly, acts only with permission. Every request passes the Permission Engine before an action runs." width="100%">
</p>

<p align="center">
  <a href="docs/PLAN.md"><img src="https://img.shields.io/badge/status-planning-FF5A1F?style=flat-square&labelColor=111110" alt="Status: planning"></a>
  <a href="docs/PLAN.md"><img src="https://img.shields.io/badge/plan-v0.10-EEEAE2?style=flat-square&labelColor=111110" alt="Plan v0.10"></a>
  <a href="docs/adr/"><img src="https://img.shields.io/badge/decisions-31_ADRs-EEEAE2?style=flat-square&labelColor=111110" alt="31 decision records"></a>
  <a href="docs/security/threat-model.md"><img src="https://img.shields.io/badge/threat_model-STRIDE_%C2%B7_OWASP_Agentic-EEEAE2?style=flat-square&labelColor=111110" alt="Threat model: STRIDE and OWASP Agentic Top 10"></a>
  <a href="https://github.com/eerenyilmazz/mell-assistant/actions/workflows/docs.yml"><img src="https://github.com/eerenyilmazz/mell-assistant/actions/workflows/docs.yml/badge.svg" alt="Docs CI"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-strict-1B1A18?style=flat-square&logo=typescript&logoColor=EEEAE2&labelColor=111110" alt="TypeScript">
  <img src="https://img.shields.io/badge/NestJS-backend-1B1A18?style=flat-square&logo=nestjs&logoColor=EEEAE2&labelColor=111110" alt="NestJS">
  <img src="https://img.shields.io/badge/Svelte_5-UI-1B1A18?style=flat-square&logo=svelte&logoColor=EEEAE2&labelColor=111110" alt="Svelte 5">
  <img src="https://img.shields.io/badge/Kubuntu_26.04-host-1B1A18?style=flat-square&logo=kde&logoColor=EEEAE2&labelColor=111110" alt="Kubuntu 26.04 LTS">
  <img src="https://img.shields.io/badge/Tauri_2-desktop-1B1A18?style=flat-square&logo=tauri&logoColor=EEEAE2&labelColor=111110" alt="Tauri 2">
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-1B1A18?style=flat-square&logo=postgresql&logoColor=EEEAE2&labelColor=111110" alt="PostgreSQL with pgvector">
  <img src="https://img.shields.io/badge/Ollama-local-1B1A18?style=flat-square&logo=ollama&logoColor=EEEAE2&labelColor=111110" alt="Ollama">
  <img src="https://img.shields.io/badge/MCP-2026--07--28-1B1A18?style=flat-square&labelColor=111110" alt="MCP 2026-07-28">
</p>

<h3 align="center">A local-first personal AI assistant that remembers responsibly<br>and acts on your computer only with permission.</h3>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#capabilities">Capabilities</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#security">Security</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="docs/PLAN.md"><b>Full plan</b></a>
</p>

---

> [!NOTE]
> **Status: v0.1 (phases 0–2) is implemented; phases 3 and 4 are in progress.** v0.1 passes the development gate of the [phase 2 gate review](docs/delivery/phase-2-gate.md); its host gate stays open until the Kubuntu host exists ([ADR 0029](docs/adr/0029-development-before-the-host.md)), and nothing is released before it passes. Merged since: capability packs, the apps and media packs, push-to-talk voice, the Tauri shell, the release pipeline, the `work` profile and the first part of the browser server. Open packages are in the [work breakdown](docs/delivery/work-breakdown.md).

## Overview

Mell is a personal assistant that runs on your own Linux machine. You talk to it in Turkish or English. It remembers what you ask it to remember, works with your apps, files, sites and code, and asks before it does anything that matters.

Most assistants either forget everything or remember things nobody asked for. Agents that can touch files tend to trust whatever text they read. Mell takes the opposite defaults:

| Principle | What it means |
| --- | --- |
| **Governed memory** | Every fact has a source, a confirmation state, a scope and a revision history. You can see, edit, export and truly delete it. |
| **Permission first** | The model proposes; code decides. Policy, taint tracking and approvals live outside the model and cannot be talked around. |
| **Local and measured** | Local models by default; any cloud model only within a data tier you set. Models are chosen on Turkish evaluation sets, not on English benchmarks. |
| **Everything recorded** | Every tool call, approval and memory change is in a content-free activity log you can read. |

<p align="center">
  <img src="docs/assets/features.svg" alt="Design principles: governed memory, permission first, local and measured" width="100%">
</p>

<p align="center">
  <img src="docs/assets/ui-preview.svg" alt="Concept of the Mell interface: a thread with tool receipts, a delete blocked by policy and an approval bound to launching IntelliJ IDEA; a context column with memory in use, system status and safeguards" width="100%">
  <br>
  <sub><i>Interface concept: what you asked, what Mell did, and the one decision it needs from you.</i></sub>
</p>

## Capabilities

Mell is an **orchestrator**. It plans a request, checks every step against policy and hands each step to the right executor. New abilities arrive as capability packs without changing the core.

| Area | What Mell does | Phase | Reference |
| --- | --- | --- | --- |
| Conversation and memory | Streaming chat; explicit, scoped memory with hybrid retrieval | 1–2 | [Plan 10](docs/PLAN.md#10-memory-design) |
| Apps, media and system | Open apps and URLs, control Spotify and volume, switch windows | 3–4 | [Plan 9.8](docs/PLAN.md#98-capabilities--ask-for-anything) |
| Browser | Read and use sites in a dedicated browser profile; you sign in yourself | 4 | [ADR 0015](docs/adr/0015-browser-pack.md) |
| Coding | Delegate changes to Claude Code or Codex in a sandboxed worktree; you get a diff | 4 | [ADR 0014](docs/adr/0014-orchestrator-and-coding-delegation.md) |
| Any model | Local, free and paid providers as configuration, each limited by a data tier | 1 | [ADR 0022](docs/adr/0022-multi-provider-models-with-data-tiers.md) |
| Work and personal | Separate profiles; no commits by Mell in the work profile | 1–4 | [ADR 0019](docs/adr/0019-profiles.md), [ADR 0021](docs/adr/0021-no-commits-in-work-profile.md) |
| Recipes | Learned workflows replayed deterministically after your review | 6 | [ADR 0016](docs/adr/0016-recipes.md) |
| Proactive and remote | Schedules, heartbeat and a Telegram channel, all with reduced permissions | 6 | [ADR 0017](docs/adr/0017-proactive-tasks.md), [ADR 0018](docs/adr/0018-telegram-channel.md) |
| Persona | One stable, versioned character per profile; memory cannot rewrite it | 1 | [Plan 6.13](docs/PLAN.md#613-persona), [ADR 0028](docs/adr/0028-persona-engine.md) |
| Voice | Push-to-talk loop first, then streaming Turkish speech within a latency budget | 3 (basic), 5 | [Plan 11](docs/PLAN.md#11-voice-phase-5) |

### Ask for anything

| You say (in Turkish or English) | Mell does | Policy |
| --- | --- | --- |
| "Play some lo-fi on Spotify." | Starts playback through the media pack | Control, automatic once you allow the pack |
| "Open the Mell project in IntelliJ." | Launches the IDE with the project | Launch |
| "Set the volume to half." | Sets system volume | Control |
| "Open this ticket, explain it, then fix it in ~/work/api." | Shows a frozen task plan, reads the page through a tool-less reader, explains it, then hands the fix to a coding agent and returns a diff | Launch · Read · Delegate (approved) |
| "Every morning at 9, send me the CI and pull request status on Telegram." | Schedules a background check that only reports | Read; background runs cannot act |
| "Delete the old PDFs in Downloads." | Lists the files, then stops: deleting after reading untrusted file names needs a clean, approved turn | Destructive |

## Architecture

<p align="center">
  <img src="docs/assets/architecture.svg" alt="Architecture: one Linux host with the UI, the NestJS backend and its modules, Ollama, PostgreSQL, device and browser MCP servers and a sandboxed coding agent; cloud model providers, Telegram and coding-agent providers are external and opt-in" width="100%">
</p>

| Decision | In practice |
| --- | --- |
| **One host** | One Kubuntu machine holds all state, credentials and policy ([ADR 0013](docs/adr/0013-single-linux-host.md), [ADR 0020](docs/adr/0020-kubuntu-lts-plasma-wayland.md)). |
| **Nothing listens that doesn't have to** | Every service binds to loopback; MCP servers use stdio and open no port; Telegram uses outbound long polling. |
| **Modular monolith** | NestJS modules with enforced boundaries; no microservices to operate ([ADR 0001](docs/adr/0001-typescript-end-to-end-nestjs-monolith.md)). |
| **One store** | PostgreSQL with pgvector and Turkish full-text search for facts, vectors and audit ([ADR 0002](docs/adr/0002-postgresql-pgvector-single-store.md)). |
| **First-party tools** | MCP servers written in this repository, with pinned tool definitions ([ADR 0003](docs/adr/0003-first-party-mcp-servers.md)). |

### How a turn works

Every message passes the same seven deterministic stages. The model decides *what to say*; code decides *what is allowed to happen*. From Phase 4, multi-step requests are planned from trusted input only and frozen before anything untrusted is read.

<p align="center">
  <img src="docs/assets/turn-pipeline.svg" alt="Turn pipeline: intake, context, generate, policy, execute, respond, record, with a tool proposal loop" width="100%">
</p>

<details>
<summary><b>Request flow (sequence diagram)</b></summary>

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as Svelte UI
    participant BE as Backend
    participant MEM as Memory
    participant PE as Permission Engine
    participant OL as Ollama
    participant D as Device MCP

    U->>UI: Message (Turkish)
    UI->>BE: POST message · Idempotency-Key · Correlation-Id
    BE->>MEM: Hybrid retrieval (scope + global)
    MEM-->>BE: Confirmed facts as data
    BE->>OL: Stream with allowed tools
    OL-->>BE: Tool proposal
    BE->>PE: Evaluate (class, scope, taint)
    PE->>D: Execute if allowed or approved
    D-->>BE: Result (untrusted, taints turn)
    BE->>OL: Continue with result
    OL-->>UI: Tokens over SSE
```

</details>

## Security

An agent that combines private data, untrusted content and a way to send data out can be turned against its user. Mell is designed so that a prompt injection, at worst, produces a wrong answer, never a harmful action.

<p align="center">
  <img src="docs/assets/security-model.svg" alt="Lethal trifecta with external communication removed while a turn is tainted, and eight defence layers" width="100%">
</p>

| Layer | Control | Reference |
| --- | --- | --- |
| Policy outside the model | Eight action classes; the Permission Engine decides, the model only proposes | [Plan 9.2](docs/PLAN.md#92-action-classes) |
| Content-based taint | Reading any file, page or tool output taints the turn; External and Destructive actions are then blocked | [ADR 0004](docs/adr/0004-permission-engine-and-content-based-taint.md) |
| Plan integrity | Frozen plans from trusted input, a quarantined reader with no tools, per-value provenance (after CaMeL and Meta's Rule of Two) | [ADR 0023](docs/adr/0023-plan-then-execute-and-quarantined-reader.md) |
| Bound approvals | Approval tied to the tool definition, arguments, resolved targets and expiry; re-verified at execution; designed against fatigue | [ADR 0010](docs/adr/0010-bind-approvals-to-verified-fingerprint.md), [ADR 0024](docs/adr/0024-approval-design-against-fatigue.md) |
| Data tiers | Free providers that may train never see memory, files or work data | [ADR 0022](docs/adr/0022-multi-provider-models-with-data-tiers.md) |
| Isolation | Coding agents in a sandboxed worktree without credentials; dedicated browser profile | [ADR 0014](docs/adr/0014-orchestrator-and-coding-delegation.md), [ADR 0015](docs/adr/0015-browser-pack.md) |
| Network | No listening ports beyond loopback; Docker ports bound to `127.0.0.1` | [ADR 0008](docs/adr/0008-authenticated-localhost-loopback-services.md), [ADR 0009](docs/adr/0009-device-connectivity-without-listening-ports.md) |
| Supply chain and secrets | Lockfile-only installs, release-age delay, no install scripts, signed releases; secrets only in the Secret Service store | [Plan 6.8](docs/PLAN.md#68-supply-chain-controls), [ADR 0026](docs/adr/0026-secrets-management.md), [ADR 0027](docs/adr/0027-releases-and-updates.md) |

Threats, mitigations and the tests that verify them are in the [threat model](docs/security/threat-model.md): STRIDE per trust boundary, the OWASP Top 10 for Agentic Applications (2026) mapping, abuse cases and 23 security tests.

## Technology stack

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (`strict`), end to end | One language for backend, UI, MCP servers and desktop shell ([ADR 0001](docs/adr/0001-typescript-end-to-end-nestjs-monolith.md)) |
| Backend | Node.js LTS · NestJS · Zod | Modules, dependency injection and guards that mirror the layered design |
| Data | PostgreSQL · pgvector · Drizzle | Facts, vectors and Turkish full-text search in one store |
| AI | Vercel AI SDK behind internal ports · Ollama · any OpenAI-compatible provider | Local first; every provider with a data tier ([ADR 0006](docs/adr/0006-manual-model-selection-first.md), [ADR 0022](docs/adr/0022-multi-provider-models-with-data-tiers.md)) |
| Tools | Model Context Protocol, official TypeScript SDK · Playwright | First-party servers with pinned definitions |
| Coding agents | Claude Agent SDK · Codex CLI | Delegated, sandboxed, diff-only ([ADR 0014](docs/adr/0014-orchestrator-and-coding-delegation.md)) |
| UI | Svelte 5 · SvelteKit (static) · shadcn-svelte · Tailwind | Fine-grained updates for token streaming ([ADR 0011](docs/adr/0011-svelte-5-frontend.md)) |
| Desktop | Kubuntu 26.04 LTS · Plasma on Wayland · Tauri 2 | One platform; AppImage and `.deb`; signed updates |
| Voice *(Phase 5)* | LiveKit Agents (Node.js), self-hosted | Same language, measured latency budget |
| Quality | Vitest · Testcontainers · Playwright · dependency-cruiser · OpenTelemetry | Tests, architecture rules, per-stage traces and [evaluation sets](docs/testing/evaluation.md) |

## Roadmap

<p align="center">
  <img src="docs/assets/roadmap.svg" alt="Roadmap with nine phases; phases 0 to 2 form v0.1 followed by a quality gate" width="100%">
</p>

| Phase | Focus | State |
| --- | --- | --- |
| Planning | Plan, decision records, threat model, operations and evaluation specifications | Done |
| 0 | Validation spikes (including Turkish voice), repository foundation, CI, Docker on loopback, host setup | Foundation done; spikes open (need the Linux host) |
| 1–2 | v0.1: Turkish chat, persona, provider registry, explicit memory, read-only device tools, Permission Engine | Implemented; [gate review](docs/delivery/phase-2-gate.md): development gate met, host gate and live evaluation on the host open |
| 3–4 | Desktop shell, push-to-talk voice loop, capability packs, browser, delegation to coding agents | In progress ([work breakdown](docs/delivery/work-breakdown.md)); system and window control and host checks wait for the Linux host |
| 5–8 | Streaming voice, recipes and automation, Telegram, import, hardening | Planned |

<details>
<summary><b>What v0.1 includes</b></summary>

- Local Turkish chat with streaming, history, cancellation and idempotent requests
- Provider registry with data tiers; manual model selection per conversation
- Explicit, scoped memory with a Memory Center (view, edit, export, delete)
- Read-only device tools (`filesystem.list`, `filesystem.read`, `system.status`) behind the Permission Engine
- Activity log of every tool call, approval and memory change; encrypted daily backups

Exit criteria for each phase are in [plan section 15](docs/PLAN.md#15-delivery-phases). Decisions still open are resolved during implementation: OD-9, OD-10, OD-12 and OD-13 ([plan section 18](docs/PLAN.md#18-open-decisions)).

</details>

## Documentation

| Document | What you'll find |
| --- | --- |
| [Project plan](docs/PLAN.md) | Scope, prior art, architecture, permission model, memory, voice, data model, phases, risks |
| [Decision records](docs/adr/) | 31 ADRs, each with context, options, consequences, risk and rollback |
| [Threat model](docs/security/threat-model.md) | Assets, adversaries, STRIDE per boundary, OWASP Agentic Top 10, abuse cases, security tests |
| [Operations](docs/operations/README.md) | Data lifecycle and backups, secrets, releases and updates, observability |
| [Evaluation sets](docs/testing/evaluation.md) | Turkish chat, tool calls, memory, prompt injection, data tiers, plans, delegation |
| [User journeys](docs/product/user-journeys.md) | Eleven day-to-day journeys, what you see, and how each fails safely |
| [API conventions](docs/api/conventions.md) | Authentication, errors, pagination, idempotency, SSE event catalogue |
| [Validation spikes](docs/testing/spikes.md) | Ten experiments that test the riskiest assumptions before product code |
| [Work breakdown](docs/delivery/work-breakdown.md) | Phase 0–4 work packages, order, roles and the phase-entry review |
| [Glossary](docs/GLOSSARY.md) | Taint, approval binding, quarantined reader, data tier and other terms |
| [Documentation index](docs/README.md) | Everything, organised by what you need |

<details>
<summary><b>Repository layout</b></summary>

```text
mell-assistant/
├── apps/                 backend, ui, device-mcp, mcp-browser, voice
├── packages/             contracts (Zod schemas), eval (evaluation harness)
├── eval/                 evaluation sets
├── infrastructure/       Docker Compose (loopback-only), systemd units
├── docs/                 plan, ADRs, threat model, operations, testing
├── scripts/              backup and restore test, checks, asset build
└── .github/              CI, pull request template, code owners
```

Full layout: [plan section 20](docs/PLAN.md#20-repository-layout).

</details>

## Getting started

Requirements: Node.js 24, pnpm 10, Docker.

```bash
pnpm install --frozen-lockfile
docker compose -f infrastructure/docker-compose.yml up -d   # PostgreSQL and Ollama on 127.0.0.1
MELL_DATABASE_URL=postgres://... pnpm --filter @mell/backend migrate up
MELL_DATABASE_URL=postgres://... pnpm --filter @mell/backend start   # prints a one-time launch token
pnpm --filter @mell/ui dev                                            # http://localhost:5173
```

Checks: `pnpm typecheck && pnpm lint && pnpm format:check && pnpm depcruise && pnpm test`. Database tests run when `MELL_TEST_DATABASE_URL` points at a PostgreSQL 18 server; without it they are skipped. Backups and the restore test: [host setup](docs/operations/host-setup.md).

## Contributing

Pull requests only; `main` is protected. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. Every decision is recorded in [`docs/adr/`](docs/adr/), and accepted ADRs are changed only by a superseding ADR. Report vulnerabilities as described in [`SECURITY.md`](SECURITY.md), not in public issues.

## Playbook

This project follows [agent-playbook](https://github.com/eerenyilmazz/agent-playbook). Contributors and coding agents load its rules as described in [`AGENTS.md`](AGENTS.md).

- Templates: software, desktop, web
- Roles: backend, frontend, qa-security, security-reviewer, code-reviewer, decision-maker, technical-writer, devops-cloud
- Stack: TypeScript (strict) on Node.js LTS · NestJS · Drizzle · PostgreSQL + pgvector · Vercel AI SDK · MCP TypeScript SDK · Svelte 5 · Tauri 2

### Overrides

Only values that differ from the playbook defaults.

| Rule | Default | This project | Reason |
| --- | --- | --- | --- |
| API p95 read latency | 300 ms | 300 ms, but chat is measured as time-to-first-token (baseline set in Phase 1) | Streaming responses; total duration depends on answer length |
| API p95 write latency | 800 ms | 800 ms, excluding model calls | Model latency is tracked separately per model |
| Browser matrix | latest 2 majors | WebKitGTK via Tauri on Linux; latest Chrome for development | Desktop shell, single platform |
| Sprint length | 1–2 weeks | No sprints; phase-based delivery with exit criteria | Work is gated by phase exit criteria, not time boxes |
| Release watch window | 60 min | Not applicable until a packaged release exists | No production deployment |
| Severity response times | Sev1 now / Sev2 1 h / Sev3 next day | Best effort | Personal project |

### Out of scope

See [Non-Goals](docs/PLAN.md#42-non-goals-v01): microservices, model training, third-party plugins or MCP servers, messaging channels other than Telegram, unattended destructive or external actions.

## License

Copyright (c) 2026 Eren Yılmaz. All rights reserved. The source is publicly visible for evaluation only; see [`LICENSE`](LICENSE). To request permission to use any part of it, contact [@eerenyilmazz](https://github.com/eerenyilmazz).

---

<p align="center">
  <sub>Maintained by <a href="https://github.com/eerenyilmazz">@eerenyilmazz</a> · designed in the open · every decision recorded</sub>
</p>
