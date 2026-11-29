<p align="center">
  <img src="docs/assets/banner.svg" alt="Mell — remembers responsibly, acts only with permission" width="100%">
</p>

<p align="center">
  <a href="docs/PLAN.md"><img src="https://img.shields.io/badge/status-planning-FF5A1F?style=flat-square&labelColor=111110" alt="Status: planning"></a>
  <a href="docs/PLAN.md"><img src="https://img.shields.io/badge/plan-v0.8-EEEAE2?style=flat-square&labelColor=111110" alt="Plan v0.8"></a>
  <a href="docs/adr/"><img src="https://img.shields.io/badge/decisions-27_ADRs-EEEAE2?style=flat-square&labelColor=111110" alt="27 decision records"></a>
  <a href="https://github.com/eerenyilmazz/mell-assistant/actions/workflows/docs.yml"><img src="https://github.com/eerenyilmazz/mell-assistant/actions/workflows/docs.yml/badge.svg" alt="Docs CI"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-strict-1B1A18?style=flat-square&logo=typescript&logoColor=EEEAE2&labelColor=111110" alt="TypeScript">
  <img src="https://img.shields.io/badge/NestJS-backend-1B1A18?style=flat-square&logo=nestjs&logoColor=EEEAE2&labelColor=111110" alt="NestJS">
  <img src="https://img.shields.io/badge/Svelte_5-UI-1B1A18?style=flat-square&logo=svelte&logoColor=EEEAE2&labelColor=111110" alt="Svelte 5">
  <img src="https://img.shields.io/badge/Linux-host-1B1A18?style=flat-square&logo=linux&logoColor=EEEAE2&labelColor=111110" alt="Linux">
  <img src="https://img.shields.io/badge/Tauri_2-desktop-1B1A18?style=flat-square&logo=tauri&logoColor=EEEAE2&labelColor=111110" alt="Tauri 2">
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-1B1A18?style=flat-square&logo=postgresql&logoColor=EEEAE2&labelColor=111110" alt="PostgreSQL with pgvector">
  <img src="https://img.shields.io/badge/Ollama-local-1B1A18?style=flat-square&logo=ollama&logoColor=EEEAE2&labelColor=111110" alt="Ollama">
  <img src="https://img.shields.io/badge/MCP-2026--07--28-1B1A18?style=flat-square&labelColor=111110" alt="MCP 2026-07-28">
</p>

<h3 align="center">A local-first personal AI assistant that remembers responsibly<br>and acts on your computer only with permission.</h3>

<p align="center">
  <a href="#why-mell">Why Mell</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#how-a-turn-works">How a turn works</a> ·
  <a href="#security-model">Security</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="docs/PLAN.md"><b>Full plan</b></a>
</p>

---

> [!NOTE]
> **Mell is in the planning phase.** There is no runnable code yet. The design, decisions and threat model are complete enough to start Phase 0; see the [project plan](docs/PLAN.md).

## Why Mell

Most assistants either forget everything or remember things you never asked them to, and agents that can touch your files tend to trust whatever text they read. Mell is designed around the opposite defaults.

<p align="center">
  <img src="docs/assets/features.svg" alt="Three principles: governed memory, permission first, local and Turkish-first" width="100%">
</p>

<p align="center">
  <img src="docs/assets/ui-preview.svg" alt="Concept of the Mell command surface: an editorial thread with tool receipts, a delete blocked by policy and an approval bound to launching IntelliJ IDEA; a context column with memory in use, system, devices and safeguards; a command bar in listening state" width="100%">
  <br>
  <sub><i>Concept of the command surface — what you asked, what Mell did, and the one decision it needs from you.</i></sub>
</p>

## Ask for anything

Mell is not limited to chat. It is an orchestrator: abilities arrive as capability packs, heavy coding goes to Claude Code or Codex in a sandbox, and repeated workflows become reviewed recipes. The list keeps growing without changing the core:

| You say | Mell does | Policy |
| --- | --- | --- |
| "Spotify'dan biraz lo-fi aç" | Starts playback through the media pack | Control — automatic once you allow the pack |
| "Şu YouTube videosunu aç" | Opens the link in your browser | Launch |
| "IntelliJ'de MELL projesini aç" | Launches the IDE with the project | Launch |
| "Sesi yarıya indir" | Sets system volume | Control |
| "Şu sayfaya gir, maddeyi açıkla, sonra ~/work/api'de düzelt" | Shows a task plan, reads the page in its own browser profile, explains it, then hands the fix to a coding agent and returns a diff on a new branch | Launch · Read · Delegate (approved) |
| "Her sabah 9'da CI ve PR durumunu Telegram'dan yaz" | Schedules a background check that only reports | Read — background runs cannot act |
| "İndirilenler'deki eski PDF'leri sil" | Lists files, then stops: deleting after reading untrusted file names needs a clean, approved turn | Destructive |

Catalog, rules and phases: plan sections [9.8 Capabilities](docs/PLAN.md#98-capabilities--ask-for-anything), [6.10 Orchestration and Delegation](docs/PLAN.md#610-orchestration-and-delegation), [9.9 Browser](docs/PLAN.md#99-browser) and [9.10 Recipes](docs/PLAN.md#910-recipes).

## Architecture

<p align="center">
  <img src="docs/assets/architecture.svg" alt="Architecture: one Linux host with UI, NestJS backend, Ollama, PostgreSQL and a device MCP server over stdio; optional cloud model" width="100%">
</p>

| Principle | In practice |
| --- | --- |
| **One host, one source of truth** | One Linux machine; the backend holds all state, credentials and policy ([ADR 0013](docs/adr/0013-single-linux-host.md)). |
| **Nothing listens that doesn't have to** | Ollama and PostgreSQL bind to loopback; device MCP servers open no port at all. |
| **Modular monolith** | NestJS modules with enforced boundaries — no microservices to operate. |
| **Any model, free or paid** | Every provider plugs in as configuration; a data tier decides what each may see, so free models never get your memory or files. Local by default. |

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

## How a turn works

Every message goes through the same seven deterministic stages. The model decides *what to say*; code decides *what is allowed to happen*.

<p align="center">
  <img src="docs/assets/turn-pipeline.svg" alt="Turn pipeline: intake, context, generate, policy, execute, respond, record, with a tool proposal loop" width="100%">
</p>

## Security model

Mell holds personal data and can act on your machines, so security is part of the core design. The key idea: an agent with private data, untrusted content and a way to send data out can be turned against its user — so Mell removes the third capability whenever untrusted content is in play. For multi-step tasks it also freezes the plan before reading anything untrusted, and a separate tool-less model reads pages and files, so injected text cannot add steps ([plan 9.11](docs/PLAN.md#911-plan-integrity-provenance-and-the-quarantined-reader)).

<p align="center">
  <img src="docs/assets/security-model.svg" alt="Lethal trifecta with external communication blocked while a turn is tainted, and six defence layers" width="100%">
</p>

Threats, mitigations and the tests that verify them: [threat model](docs/security/threat-model.md) (STRIDE per boundary, OWASP Top 10 for Agentic Applications 2026 mapping, abuse cases).

## Technology stack

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (`strict`), end-to-end | One language for backend, UI, MCP servers and desktop shell ([ADR 0001](docs/adr/0001-typescript-end-to-end-nestjs-monolith.md)) |
| Backend | Node.js LTS · NestJS · Zod | Modules, DI and guards that mirror the layered design |
| Data | PostgreSQL · pgvector · Drizzle | Facts, vectors and Turkish full-text in one store ([ADR 0002](docs/adr/0002-postgresql-pgvector-single-store.md)) |
| AI | Vercel AI SDK behind internal ports · Ollama · any OpenAI-compatible provider | Local first; every provider with a data tier ([ADR 0006](docs/adr/0006-manual-model-selection-first.md), [ADR 0022](docs/adr/0022-multi-provider-models-with-data-tiers.md)) |
| Tools | Model Context Protocol, official TypeScript SDK | First-party servers with pinned definitions ([ADR 0003](docs/adr/0003-first-party-mcp-servers.md)) |
| UI | Svelte 5 · SvelteKit (static) · shadcn-svelte · Tailwind | Fine-grained updates for token streaming ([ADR 0011](docs/adr/0011-svelte-5-frontend.md)) |
| Desktop | Kubuntu 26.04 LTS · Plasma Wayland · Tauri 2 | One platform; small footprint; AppImage and `.deb` ([ADR 0013](docs/adr/0013-single-linux-host.md), [ADR 0020](docs/adr/0020-kubuntu-lts-plasma-wayland.md)) |
| Voice *(Phase 5)* | LiveKit Agents (Node.js), self-hosted | Same language, measured latency budget |
| Quality | Vitest · Testcontainers · Playwright · dependency-cruiser · OpenTelemetry | Tests, architecture rules and per-stage traces |

## Roadmap

<p align="center">
  <img src="docs/assets/roadmap.svg" alt="Roadmap with nine phases; phases 0 to 2 form v0.1 followed by a quality gate" width="100%">
</p>

<details>
<summary><b>What v0.1 includes</b></summary>

- Local Turkish chat with streaming, history, cancellation and idempotent requests
- Explicit, scoped memory with a Memory Center (view, edit, export, delete)
- Manual model selection; one resident local model plus embeddings
- Read-only device tools (`filesystem.list`, `filesystem.read`, `system.status`) behind the Permission Engine
- Activity log of every tool call, approval and memory change

Exit criteria for each phase: [plan, Section 15](docs/PLAN.md#15-delivery-phases).

</details>

## Documentation

| | Document | What you'll find |
| --- | --- | --- |
| 📘 | [Project plan](docs/PLAN.md) | Scope, prior-art review, architecture, permission model, memory, voice, data model, evaluation, phases, risks |
| 🧭 | [Decision records](docs/adr/) | 27 ADRs with options, risks and rollback |
| ⚙️ | [Operations](docs/operations/README.md) | Data lifecycle and backups, secrets, releases and updates, observability |
| 🧪 | [Evaluation sets](docs/testing/evaluation.md) | Turkish chat, tool calls, memory, prompt injection, data tiers, plans |
| 🛡️ | [Threat model](docs/security/threat-model.md) | Assets, adversaries, STRIDE, OWASP Agentic Top 10, security tests |
| 📖 | [Glossary](docs/GLOSSARY.md) | Taint, approval binding, turn pipeline and other terms |
| 🗂️ | [Documentation index](docs/README.md) | Everything else, organised by what you need |

## Run

Not runnable yet. Commands for local start, tests and required environment variables are added here in Phase 0 ([plan](docs/PLAN.md#phase-0--foundation)).

## Owner

Eren ([@eerenyilmazz](https://github.com/eerenyilmazz))

## Playbook

This project follows [agent-playbook](https://github.com/eerenyilmazz/agent-playbook). Agents and contributors load its rules as described in [`AGENTS.md`](AGENTS.md).

- Templates: software, desktop, web
- Roles: backend, frontend, qa-security, security-reviewer, code-reviewer, decision-maker, technical-writer, devops-cloud
- Stack: TypeScript (strict) on Node.js LTS · NestJS · Drizzle · PostgreSQL + pgvector · Vercel AI SDK · MCP TypeScript SDK · Svelte 5 · Tauri 2

### Overrides

Only values that differ from the playbook defaults.

| Rule | Default | This project | Reason |
| --- | --- | --- | --- |
| API p95 read latency | 300 ms | 300 ms, but chat is measured as time-to-first-token (baseline set in Phase 1) | Streaming responses; total duration depends on answer length |
| API p95 write latency | 800 ms | 800 ms, excluding model calls | Model latency is tracked separately per model |
| Browser matrix | latest 2 majors | WebKitGTK via Tauri on Linux; latest Chrome for development | Desktop shell, single user |
| Sprint length | 1–2 weeks | No sprints; phase-based delivery with exit criteria | Single developer, part-time |
| Release watch window | 60 min | Not applicable until a packaged release exists | No production deployment |
| Severity response times | Sev1 now / Sev2 1 h / Sev3 next day | Best effort | Personal project |

### Out of scope

See [Non-Goals](docs/PLAN.md#42-non-goals-v01): microservices, model training, third-party plugins or MCP servers, messaging-channel integrations, unattended destructive or external actions.

## Contributing

Pull requests only; `main` is protected. Read [`CONTRIBUTING.md`](CONTRIBUTING.md). Decisions are recorded in [`docs/adr/`](docs/adr/). Report vulnerabilities as described in [`SECURITY.md`](SECURITY.md).

## License

Not licensed yet. Until a license is added, all rights are reserved by the author.

---

<p align="center">
  <sub>Designed in the open · documentation-first · every decision recorded</sub>
</p>
