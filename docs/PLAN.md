# Mell — Project Plan

| Field         | Value                                                |
| ------------- | ---------------------------------------------------- |
| Status        | Draft v0.10 — for review                             |
| Owner         | Eren                                                 |
| Last updated  | 2027-01-02                                           |
| Document type | Plan (no implementation in this phase)               |
| Changes v0.10 | Reviewed self-improvement: Mell proposes changes to its memory, recipes, models, settings and code, and the owner approves each one; protected parts are never proposed (6.14, ADR 0031) |
| Changes v0.9  | Persona engine separate from memory: versioned persona per profile, rendered as a fixed layer, never changed by memory, checked by a persona evaluation set (6.13, ADR 0028, `personas` table); voice brought forward: spike S10 on Turkish STT/TTS in Phase 0 and a push-to-talk voice loop v0 in Phase 3, full streaming voice stays in Phase 5 (11.1) |
| Changes v0.8.5 | UI and documentation graphics move to a formal technical style: light neutral surfaces, one blue accent, IBM Plex Sans and Mono; all graphic text in English (16) |
| Changes v0.8.4 | Editorial: product name written as "Mell" throughout; UI sketch path and alignment fixed |
| Changes v0.8.3 | Validation spikes S1–S9 at the start of Phase 0; work breakdown for Phases 0–2 with a phase-entry review rule; documentation consistency check in CI (19) |
| Changes v0.8.2 | API conventions (errors, pagination, idempotency, SSE event catalogue) and user journeys added; non-CRUD endpoints become sub-resources (13.2) |
| Changes v0.8.1 | Repository layout (20) aligned with the evaluation sets and the operations and testing documents; README rewritten |
| Changes v0.8  | Host OS decided: Kubuntu 26.04 LTS, Plasma on Wayland (OD-8 closed, ADR 0020); employer allows code in Mell, no commits in `work` (OD-11 answered, ADR 0021); every provider, free and paid, behind data tiers (7.6, OD-4 closed, ADR 0022); plan-then-execute with a quarantined reader and per-value provenance (9.11, ADR 0023); approval design against fatigue (9.12, ADR 0024); operations specs for data lifecycle, secrets, releases and observability, and evaluation sets (ADRs 0025–0027, `docs/operations/`, `docs/testing/`); orchestrator role, task plans and delegation to Claude Code / Codex with the Delegate class (6.10, ADR 0014); browser pack (9.9, ADR 0015); recipes (9.10, ADR 0016); proactive tasks (ADR 0017); Telegram channel (ADR 0018); work/personal profiles (6.11, ADR 0019); data model, phases, risks and open decisions updated |
| Changes v0.7  | Single Linux host: Windows and macOS removed from scope (ADR 0013); topology, device integration, phase 3, data model and open decisions updated; Linux-specific network and desktop notes (6.3, 12) |
| Changes v0.6  | Open-ended capabilities: capability packs, catalog and Control action class (9.8, 9.2, ADR 0012); phases 3–4 re-scoped; `capabilities` table |
| Changes v0.5.3 | UI design direction: calm command surface with an editorial thread and context column; design tokens; anti-patterns to avoid (16, 16.6) |
| Changes v0.5.2 | Frontend decided: Svelte 5 (OD-5 closed, ADR 0011); streaming-rendering rules for the chat UI (16.0) |
| Changes v0.5.1 | Read-tool size and count limits (9.7); threat model linked from Section 12. See `CHANGELOG.md` for earlier versions |
| Changes v0.5  | Fixes from external review of v0.4: device connectivity without listening ports (6.3), turn pipeline and cross-cutting concerns (6.5, 6.9), content-based taint (9.3), approval binding against TOCTOU (9.4), hybrid memory retrieval (10.9), consistent voice budget (11.2), data model aligned with ER diagram (13.1); project now follows `agent-playbook` (19) |

---

## 1. Purpose

This document defines the scope, architecture, delivery phases and engineering rules for **Mell**, a personal AI assistant platform. It is the single reference for what will be built, in what order, what is explicitly out of scope, and why.

Mell is not intended to be a voice-enabled chatbot. The long-term goal is a personal assistant that:

- maintains a persistent, user-controlled memory with provenance;
- selects among local and cloud language models per task;
- performs actions on the user's computers through a permission-gated tool layer;
- adapts to confirmed user preferences over time.

The guiding principle is **a small, reliable, secure core first**. Voice, multi-agent orchestration and proactive features are added incrementally on top of it, and only after the core has passed its evaluation gates.

## 2. Positioning

Mature open-source chat front ends for local models already exist (see Section 3.1). Re-implementing a general chat UI is therefore not where Mell adds value. Mell's differentiators are:

1. **Governed memory** — every fact has a source, a confirmation state, a validity window and a scope; the user can inspect, export and delete all of it.
2. **Permissioned device actions** — actions on the user's machines are decided by a deterministic policy engine outside the model, with full audit.
3. **Turkish-first interaction** — model, embedding and voice choices are evaluated on Turkish, not assumed from English benchmarks.
4. **Open-ended capabilities** — the user can ask for anything ("play something on Spotify", "open this YouTube video", "open my project in IntelliJ"); new abilities are added as capability packs without changing the core or the interface (9.8).

Work that does not serve one of these four is a candidate for reuse rather than custom implementation.

## 3. Prior Art and Lessons Learned

Before fixing the architecture, comparable projects and their documented failures were reviewed. Each lesson below maps to a concrete decision in this plan.

### 3.1 Summary

| Project / source | What it is | Lesson | Decision in this plan |
| --- | --- | --- | --- |
| OpenClaw (formerly Clawdbot / Moltbot) | Self-hosted, always-on personal assistant with persistent memory, shell access and a third-party skill marketplace | Security researchers documented malicious marketplace skills performing data exfiltration and prompt injection, internet-exposed instances, poor secret handling, a flaw letting malicious websites hijack the local agent, and unexpectedly high model bills. Persistent memory combined with autonomy was singled out as an amplifier of risk. | No third-party skills/servers in v0.x (Sec. 9.6); localhost backend requires authentication and origin checks (Sec. 12); spend cap (Sec. 12); memory treated as a security boundary (Sec. 10.6) |
| Google DeepMind, CaMeL (2025) | Defence that separates control flow from data flow and tracks capabilities per value | Untrusted data must not change what the agent does; per-value provenance stops exfiltration | Plan-then-execute, quarantined reader, provenance labels (9.11, ADR 0023) |
| "Design Patterns for Securing LLM Agents against Prompt Injections" (2025) | Six patterns, among them plan-then-execute, dual LLM and context minimisation | Provable resistance comes from constraining the agent, not from detection | Same as above (9.11) |
| Meta, Agents Rule of Two (2025) | At most two of: untrusted input, private data, state change or external communication per session, otherwise human approval | Adds state change to the trifecta | Rule of Two mapping per component (9.11); approvals designed against fatigue (9.12) |
| Simon Willison, "lethal trifecta" | Threat model for agents | An agent that combines access to private data, exposure to untrusted content and the ability to communicate externally can be made to exfiltrate data by prompt injection; the reliable mitigation is to remove one of the three legs, not to rely on guardrails. | Trifecta rule enforced by the permission engine (Sec. 9.3); no external-communication tools before Phase 6 |
| MCP security research (2025–2026) | Academic and vendor analyses of MCP clients and servers | Tool poisoning — malicious instructions hidden in tool metadata — was found to be the most prevalent client-side MCP vulnerability; most tested clients validated tool definitions insufficiently. Tool definitions can also change after approval ("rug pull"). | First-party MCP servers only; tool definitions pinned by hash and re-approved on change; full tool descriptions visible in UI (Sec. 9.6) |
| Exposed Ollama instances | Internet-wide scans (Cisco Talos, SentinelLABS/Censys, Rapid7) | Ollama binds to localhost by default, yet scans in 2025–2026 found from ~1,100 up to ~175,000 reachable hosts, many of them abused by third parties. Exposure typically comes from a single bind-address change. | Ollama never bound to a non-loopback interface; cross-device access only via backend over private network; startup self-check (Sec. 12) |
| Qwen3 + Ollama tool calling | Bug reports across CrewAI, Strix, n8n, Home Assistant, Ollama issues | Tool calling with Qwen-family models through Ollama is usable but inconsistent: tool calls returned as plain text, template/parser mismatches, second tool in a chain not executed. Some users resolved issues by switching runtime. | Tool-call contract tests; strict parsing with rejection; pinned Ollama version; runtime behind a port so llama.cpp can replace Ollama (Sec. 7.4) |
| Ollama model scheduling | Ollama docs and community guides | Switching models evicts the previous one depending on `OLLAMA_MAX_LOADED_MODELS`; default keep-alive is 5 minutes; cold loads dominate latency. | One resident chat model plus one embedding model; explicit keep-alive configuration (Sec. 7.3) |
| ChatGPT memory | Large consumer memory feature | Users reported silently lost memories, entries changed or replaced without notice, no capacity warning, and context from separate areas of life spilling together. | Memory export and backup; no silent overwrite; visible capacity; scoped memory spaces (Sec. 10) |
| Mem0, Letta (MemGPT) | Agent-memory frameworks | Two distinct shapes: an extraction-based memory layer called from any agent (Mem0) versus a full agent runtime where memory is the core abstraction (Letta). Public benchmark claims between vendors are disputed. | Own memory module following the extraction-layer shape; no runtime lock-in; judge with our own Turkish evaluation set, not vendor benchmarks (Sec. 10, 14) |
| Mycroft AI → OpenVoiceOS | Open-source voice assistant company, shut down in 2023 | Ran out of funds and was damaged by patent litigation; the community fork survived. Building a full voice stack is expensive even for a funded team. | Voice assembled from existing components; no custom hardware; deferred to Phase 5 (Sec. 11) |
| openWakeWord, Home Assistant, Porcupine | Wake-word engines | openWakeWord's standard training pipeline is English-oriented; non-English wake words require extra effort and still produce false activations. Turkish is not among Porcupine's published languages. | Push-to-talk / hotkey first; Turkish wake word is a separate, late, measured experiment (Sec. 11) |
| Voice agent latency guides (Twilio, ElevenLabs, NVIDIA) | Production voice-agent benchmarks | Sub-second end-to-end latency is the common target; the budget is dominated by end-of-utterance detection and LLM time-to-first-token. | Explicit latency budget and per-stage tracing in Phase 5 (Sec. 11.2) |
| Open WebUI, LibreChat | Self-hosted chat front ends | Both are mature, actively maintained, work with Ollama and support tools/MCP. | Chat UI kept minimal; Mell does not compete on chat UX (Sec. 2) |
| Turkish embedding research (TR-MTEB, TurkColBERT, TurkEmbed) | Turkish retrieval benchmarks and models | Turkish-specific and Turkish-adapted encoders exist and are benchmarked separately from English-centric models. | Embedding chosen by a Turkish recall test across several candidates (Sec. 7.2, 14.3) |
| npm / PyPI supply-chain worms (Shai-Hulud family, 2025–2026) | Self-propagating malware in package registries | Repeated waves compromised hundreds of npm packages at a time, including through hijacked CI release pipelines; one campaign also reached PyPI. The worm's source was published, lowering the bar for copycats. | Small dependency set, lockfile-only installs, lifecycle scripts disabled, minimum release age, CI-only publishing (Sec. 6.8) |
| Hermes Agent (Nous Research) | Self-hosted agent with a "closed learning loop": creates skills from experience, refines them during use, builds a user model | Learned procedures make repeated tasks faster, but self-written skills and automatic user modelling run without review | Recipes are learned but reviewed and pinned (9.10); no automatic user modelling (10.3) |
| browser-use workflow-use, Stagehand, Skyvern | Turn one successful agent run into a reusable script; fall back to the agent when a step breaks | Big gains in speed and cost; regenerated automation is applied without user review | Recipes as data with preconditions; repaired blocks need approval (9.10, ADR 0016) |
| Agent Workflow Memory (ICML 2025) | Induces reusable workflows from agent trajectories as guidance | Reported 24.6% and 51.1% relative success gains on Mind2Web and WebArena | AI blocks of recipes carry procedural notes (9.10) |
| Claude Code (Agent SDK), Codex CLI | Mature coding agents with programmatic, non-interactive modes | They can run commands, so they must be isolated; usage is billed outside the caller | Delegate class, sandboxed worktree, diff-only output (6.10, ADR 0014) |
| screenpipe | Records screen and audio continuously as AI memory | Powerful context, very high privacy cost | Not adopted |
| MCP SDK tiers (2026) | Official SDK support levels | TypeScript and Python SDKs are Tier 1 and track the current spec (2026-07-28); the Java SDK is not in the Tier 1 set. | MCP built on the TypeScript SDK (Sec. 6.7) |

### 3.2 Cross-Cutting Conclusions

1. **Security failures in personal assistants come from defaults and extensibility, not from exotic attacks.** Exposed ports, unauthenticated local endpoints, third-party skills and broad tool access are the recurring causes.
2. **Memory is both the main value and the main liability.** Silent loss, silent modification and over-eager extraction erode trust faster than missing features.
3. **Local small models are good enough for chat but unreliable for multi-step tool use.** The plan must tolerate malformed tool calls rather than assume correctness.
4. **Voice is where solo and funded projects alike overrun.** It must not block the core.

## 4. Goals and Non-Goals

### 4.1 Goals (v0.1)

1. Text chat with streaming responses through a local model.
2. Persistent conversation history.
3. Explicit memory: the user can instruct Mell to remember, recall, edit, export and delete facts.
4. A provider abstraction supporting at least one local and one cloud model.
5. Manual model selection per conversation.
6. Read-only tools exposed through a first-party MCP server, gated by the permission engine.
7. Audit logging of every tool invocation and every memory change.

### 4.2 Non-Goals (v0.1)

| Item                                          | Decision                                           |
| --------------------------------------------- | -------------------------------------------------- |
| Microservices, Kubernetes                     | Not planned                                        |
| Training or fine-tuning a base model          | Not planned                                        |
| Running 30B+ models locally                   | Out of scope for current hardware                  |
| Third-party skills, plugins or MCP servers    | Not before an explicit security review (Phase 8)   |
| Messaging channels other than Telegram        | Not planned; Telegram only, Phase 6 (ADR 0018)     |
| External-communication tools (email, upload)  | Not before Phase 6                                 |
| Real-time voice, wake word                    | Deferred (Phase 5)                                 |
| Multi-agent orchestration                     | Deferred; task plans and delegation from Phase 4 (6.10) |
| Automatic memory extraction                   | Deferred (Phase 4); explicit memory only           |
| Desktop packaging (Tauri)                     | Deferred (Phase 3); browser UI on localhost        |
| Redis                                         | Deferred until a documented need exists            |
| VPS / remote hosting                          | Decided by Open Decision OD-1                      |
| Windows and macOS hosts or devices            | Removed in v0.7 (ADR 0013)                         |
| Mobile client                                 | After desktop is stable                            |
| Unattended destructive or external actions    | Never                                              |

## 5. Constraints and Assumptions

| ID  | Constraint / Assumption |
| --- | --- |
| C-1 | Single developer working part-time alongside full-time employment and other projects. |
| C-2 | Single host: Linux desktop with an RTX 4070 Ti (12 GB VRAM) and 32 GB RAM. It is the only machine in v0.x (ADR 0013). |
| C-3 | No secondary client or remote device in v0.x; a mobile client comes later (Section 4). |
| C-4 | The host is not guaranteed to be online at all times; when it is off, Mell is off. |
| C-5 | Primary interaction language is Turkish; code, documentation and commits are in English. |
| C-6 | Single user initially; the schema is keyed by `user_id` so additional profiles can be added without rework. |

Constraint C-1 is the dominant risk. Scope decisions favour finishing a narrow, working release over a broad, partial one.

## 6. Architecture

### 6.1 Style

A **TypeScript modular monolith** (NestJS on Node.js LTS). Modules are separated by NestJS modules and enforced import rules, not by process boundaries. Extraction into separate services is not planned and will be considered only with a measured reason.

### 6.2 Deployment Topology

```mermaid
flowchart LR
    subgraph HOST["Linux host (only machine)"]
        direction TB
        UI["UI<br/>Browser / Tauri"]
        BE["mell-backend<br/>NestJS · Node LTS<br/>authenticated, 127.0.0.1"]
        OLL["Ollama<br/>127.0.0.1 only"]
        PG[("PostgreSQL + pgvector<br/>127.0.0.1 only")]
        MCP["Device MCP server<br/>Linux adapter<br/>stdio child process, no port"]
        UI --> BE
        BE --> OLL
        BE --> PG
        BE -->|"MCP over stdio"| MCP
    end

    CLOUD["Cloud AI provider<br/>opt-in, capped"]
    BE -->|"HTTPS, per data policy"| CLOUD

    classDef local fill:#1f2937,stroke:#3b82f6,color:#f9fafb
    classDef store fill:#111827,stroke:#10b981,color:#f9fafb
    classDef ext fill:#111827,stroke:#f59e0b,color:#f9fafb
    class UI,BE,OLL,MCP local
    class PG store
    class CLOUD ext
```

Key points:

- The backend is the only component that holds state, credentials and policy.
- The UI never accesses the database, the model runtime or the operating system directly.
- Nothing listens on a non-loopback interface in v0.x: the backend, Ollama and PostgreSQL bind to `127.0.0.1`, and the device MCP server has no port at all.
- The host exposes its capabilities through one first-party MCP server with a Linux adapter. How it is reached is defined in Section 6.3.

### 6.3 Device Integration and Connectivity

The original plan included a custom `mell-device-agent` protocol per OS. This plan replaces it with **one first-party MCP server per device**, using the official Tier 1 TypeScript MCP SDK for both client and servers. MCP-specific risks (Section 3.1) are addressed by first-party-only servers and pinned tool definitions (Section 9.6).

**No device MCP server opens a listening port.** The backend spawns the host's MCP server as a child process and talks to it over **stdio**; there is nothing to scan or hijack.

| Device | Transport | Who connects | Listening ports on the device |
| --- | --- | --- | --- |
| Linux host (only device in v0.x) | MCP over **stdio**: the backend spawns the server as a child process | Backend → child process | None |
| Any later remote device (e.g. mobile) | MCP over an **outbound, authenticated WebSocket** opened by a device connector, as defined in ADR 0009 | Device → backend | None |

Up to v0.6 a MacBook was the second device; it was removed in v0.7 (ADR 0013). The outbound-connector design in ADR 0009 stays the rule for any remote device added later, together with Section 12 items 3–4.

The Linux adapter uses standard desktop interfaces on Kubuntu 26.04 LTS with Plasma on Wayland (ADR 0020):

| Need | Interface |
| --- | --- |
| Open apps, files and URLs | `.desktop` entries and `xdg-open` |
| Media control (Spotify desktop, browsers) | MPRIS over the D-Bus session bus |
| Volume and mute | PipeWire (`wpctl`) |
| Secrets (OAuth tokens) | Secret Service API (GNOME Keyring or KWallet) |
| Window switching and focus | KWin scripting over D-Bus |
| System status | `/proc`, `/sys` and `nvidia-smi` |

### 6.4 Trust Boundaries

Everything outside the backend's policy layer is treated as untrusted, including the model itself.

```mermaid
flowchart TB
    subgraph TRUSTED["Trusted: deterministic code"]
        SEC["security<br/>authN / origin check"]
        PE["Permission Engine<br/>policy + taint"]
        MEMW["memory write rules"]
        AUD["activity log"]
    end

    subgraph SEMI["Semi-trusted: user"]
        USER["User input<br/>approvals"]
    end

    subgraph UNTRUSTED["Untrusted: never instructions"]
        LLM["Model output<br/>local or cloud"]
        WEB["Web pages, documents,<br/>PDFs, imports"]
        TOOLR["Tool results"]
        TOOLD["Tool definitions"]
    end

    USER --> SEC --> PE
    LLM -->|"proposed tool calls"| PE
    WEB -->|"taints the turn"| PE
    TOOLR -->|"taints the turn"| PE
    TOOLD -->|"pinned by hash"| PE
    PE --> AUD
    PE --> MEMW
```

### 6.5 Turn Pipeline

A *turn* is one user input and everything Mell does in response. Every turn passes through the same fixed stages, owned by a `TurnOrchestrator` in the `conversation` module. This is Mell's "cognitive layer" in its v0.1 form: explicit, deterministic stages around the model, not a separate planner or agent system.

```mermaid
flowchart LR
    IN["1 · Intake<br/>auth, correlation id,<br/>idempotency key"] --> CTX["2 · Context build<br/>history, retrieved memory,<br/>device status"]
    CTX --> GEN["3 · Generate<br/>model call with<br/>allowed tools"]
    GEN -->|"tool proposal"| POL["4 · Policy<br/>Permission Engine,<br/>taint, approval"]
    POL -->|"allowed / approved"| EXE["5 · Execute<br/>MCP call with<br/>bound approval"]
    EXE -->|"result (untrusted)"| GEN
    GEN -->|"final text"| OUT["6 · Respond<br/>stream to UI"]
    OUT --> REC["7 · Record<br/>messages, usage,<br/>activity, memory candidates"]
```

| Stage | Responsibility | v0.1 scope | Later |
| --- | --- | --- | --- |
| 1 Intake | Authenticate, assign correlation id, check idempotency key, open turn record | Yes | — |
| 2 Context build | Render the active persona (6.13), select history window, run memory retrieval (10.9), attach device status, mark taint of every included block | Yes | Summarised long history |
| 3 Generate | Call the selected model with a small, policy-filtered tool list; bounded tool-loop (max steps per turn) | Yes, max 4 tool steps | Rule-based routing (7.5) |
| 4 Policy | Classify each proposed call; allow, deny or create a bound approval (9.4) | Yes | — |
| 5 Execute | Run the call on the target device; feed the result back as untrusted data | Yes | Long-running tasks (Phase 6) |
| 6 Respond | Stream tokens and tool events over SSE | Yes | Spoken reply (Phase 3 v0), streaming voice (Phase 5) |
| 7 Record | Persist messages, usage, activity; propose memory candidates (Phase 4) | Yes | Candidate extraction |

Intent classification and multi-step planning are **not** separate stages in v0.1; the model does both within stage 3 under the policy of stage 4, and v0.1 tools are read-only. From Phase 4, multi-step requests use a separate planner and a quarantined reader (plan-then-execute, 9.11), so untrusted tool results no longer return to the model that chooses tools.

### 6.5.1 Chat Request Flow (v0.1)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as Svelte UI
    participant API as conversation.api
    participant APP as conversation.application
    participant MEM as memory
    participant AI as ai (ChatModelPort)
    participant OL as Ollama
    participant DB as PostgreSQL

    U->>UI: Types message (Turkish)
    UI->>API: POST /api/conversations/{id}/messages<br/>Idempotency-Key, X-Correlation-Id
    API->>APP: SendMessage use case
    APP->>DB: Insert turn (unique idempotency key)
    APP->>DB: Persist user message
    APP->>MEM: Retrieve relevant memories (active scope + global)
    MEM-->>APP: Confirmed entries as delimited data
    APP->>AI: Prompt = system + memory block + history + message
    AI->>OL: Streaming chat request
    loop Token stream
        OL-->>AI: Token
        AI-->>API: Token
        API-->>UI: SSE event
    end
    AI->>DB: model_usage_logs (model, tokens, TTFT)
    APP->>DB: Persist assistant message
    UI-->>U: Rendered answer
```

### 6.6 Technology Stack

| Layer | Choice | Introduced | Why |
| --- | --- | --- | --- |
| Language | TypeScript (`strict`) everywhere | Phase 0 | One language for backend, UI, MCP servers and desktop shell; shared schemas |
| Runtime | Node.js (active LTS) | Phase 0 | Conservative, best-supported runtime for the libraries below |
| Package manager | pnpm workspaces | Phase 0 | Strict dependency isolation; supply-chain settings (Sec. 6.8) |
| Backend framework | NestJS (Fastify adapter) | Phase 0 | Modules, DI, guards, interceptors — maps directly onto the layered design and on Spring concepts the developer already knows |
| Validation / contracts | Zod | Phase 0 | Single schema for API DTOs, tool schemas and model structured output |
| Database | PostgreSQL + pgvector | Phase 0 | Relational data and vectors in one store |
| ORM / migrations | Drizzle ORM + drizzle-kit | Phase 0 | SQL-first, typed, native pgvector column support, plain SQL migrations reviewable in PRs |
| AI integration | Vercel AI SDK (v7) behind internal ports | Phase 1 | Provider-agnostic streaming, tool calling, structured output, MCP client, tool-approval hooks |
| Local inference | Ollama via `ai-sdk-ollama` provider | Phase 1 | Keep-alive control and tool-call handling; replaceable by OpenAI-compatible endpoint or llama.cpp server |
| Embeddings fallback | Hugging Face Text Embeddings Inference (container) | Phase 2 | Serves Turkish-specific encoders not available in Ollama |
| MCP | Official TypeScript MCP SDK v2 (spec 2026-07-28) | Phase 2 | Tier 1 SDK; used for both client (backend) and device servers |
| Frontend | Svelte 5 (runes) + SvelteKit with the static adapter (SPA) + Vite | Phase 1 | Fine-grained reactivity and the smallest runtime among the candidates; official `@ai-sdk/svelte`; fits the Tauri webview (6.7.1, ADR 0011) |
| UI components | shadcn-svelte (copied source) + Tailwind CSS | Phase 1 | Components live in the repo, not as runtime dependencies |
| Client state | Svelte runes and a small typed API client generated from `packages/contracts` | Phase 1 | No global store or query library until a second use appears |
| Streaming Markdown | Block-level incremental renderer + DOMPurify | Phase 1 | Rendering cost per token stays constant (16.0) |
| Desktop shell | Tauri 2 (Linux: WebKitGTK; AppImage and `.deb`) | Phase 3 | Small footprint; backend bundled as a compiled Node sidecar on the host |
| Voice | LiveKit Agents (Node.js) + self-hosted LiveKit server | Phase 5 | Same language; WebRTC transport included; measured against alternatives |
| Testing | Vitest, Testcontainers (Node), Playwright | Phase 0–1 | Unit, integration with real PostgreSQL, end-to-end UI |
| Architecture rules | dependency-cruiser | Phase 0 | Enforces module boundaries in CI |
| Logging / tracing | pino + OpenTelemetry | Phase 0 | Structured logs; per-stage traces for chat and voice |
| Networking | Tailscale or WireGuard | With a remote client (later) | Private cross-device access; not used in v0.x (ADR 0013) |

Agent frameworks (Mastra, LangGraph.js) are deliberately **not** adopted in v0.x: the permission engine must own tool execution, and the AI SDK's lower-level loop keeps that boundary explicit. Re-evaluated in Phase 6.

### 6.7 Language and Framework Selection

Three stacks were compared for this project and this developer.

| Criterion | A. Java 21 + Spring Boot + Spring AI | B. TypeScript end-to-end (chosen) | C. Python + FastAPI |
| --- | --- | --- | --- |
| Developer expertise | Strongest (daily work) | Strong (frontend, MCP work) | Moderate |
| Languages in repo | Java + TypeScript (UI) + Rust (Tauri) | TypeScript (+ minimal Rust for Tauri) | Python + TypeScript (UI) + Rust |
| LLM toolkit maturity | Good (Spring AI 2.x) | Very good (AI SDK 7) | Very good (many options) |
| MCP SDK | Official, not Tier 1 | Tier 1, current spec | Tier 1, current spec |
| Voice frameworks | None native | LiveKit Agents (Node) | Pipecat, LiveKit Agents |
| Local ML (embeddings, STT) in-process | Weak | Weak (use containers / services) | Strongest |
| Shared types UI ↔ backend | Generated | Native (Zod schemas) | Generated |
| Supply-chain exposure | Lower (no install scripts in Maven) | Highest (npm worms 2025–2026) | Medium (PyPI also targeted) |
| Desktop packaging with Tauri | JVM sidecar, heavy | Compiled Node sidecar | Frozen Python sidecar |

**Decision: B.** The deciding factors are one language across every component, a Tier 1 MCP SDK on the current spec, the most mature provider-agnostic LLM toolkit, and a voice path that does not require a second language. ML-heavy pieces that are weak in TypeScript (Turkish embeddings, STT) are consumed as prebuilt services, not written in-process.

#### 6.7.1 Frontend framework

The owner set no language preference; the choice is made on performance and fit. The chat UI is dominated by one workload — appending streamed tokens to a growing message list — inside a desktop webview.

| Criterion | React 19 | Angular 20 | Svelte 5 (chosen) | SolidJS |
| --- | --- | --- | --- | --- |
| Update model | Component re-render + VDOM diff (compiler-memoised) | Signals (zoneless) | Compiled fine-grained updates (runes) | Runtime signals |
| js-framework-benchmark position | Behind signal-based frameworks | Middle | Top tier, close to vanilla JS | Top tier, close to vanilla JS |
| Runtime size | Largest of the four | Large | Smallest | Very small |
| Official AI SDK UI package | Yes (most complete) | Yes | Yes | Community only |
| Ecosystem for chat UIs | Largest | Medium | Medium | Small |
| Tauri fit | Good | Good | Very good (common Tauri template) | Good |

Svelte 5 combines top-tier rendering performance and the smallest runtime with an official AI SDK package; SolidJS is comparable on speed but lacks official AI SDK support. React's larger ecosystem does not outweigh its per-token re-render model for this workload. Benchmarks are re-checked against the live js-framework-benchmark results before Phase 1; the framework is behind the same REST/SSE contract, so the UI can be replaced without backend changes.

**Accepted costs:** the highest supply-chain exposure of the three (mitigated by Section 6.8), and less backend experience in Node than in Java (mitigated by NestJS, whose module/DI/guard model mirrors Spring). If either cost proves too high in Phase 0–1, option A remains viable because all AI and storage access is behind ports. Recorded as ADR 0001.

### 6.8 Supply-Chain Controls

Because Mell will hold personal data and run tools on the user's machines, a compromised dependency is a critical-severity event.

1. **Lockfile-only installs** (`pnpm install --frozen-lockfile`) locally and in CI.
2. **Dependency lifecycle scripts disabled**; any package that needs a build script is allow-listed explicitly with a reason.
3. **Minimum release age**: newly published versions are not installed until they have been public for a set number of days, so fast-moving worm waves are usually caught before adoption.
4. **Small dependency set**: every new dependency needs a justification; UI components are copied source, not packages.
5. **Automated audit** in CI (`pnpm audit` plus a supply-chain scanner) on every PR; Renovate or Dependabot with grouped, delayed updates.
6. **No publish credentials** on developer machines; nothing is published to npm from this repository.
7. **Secrets** never in `.env` files committed to git; developer machine tokens scoped and short-lived.
8. **Container images** pinned by digest for PostgreSQL, Ollama, TEI and LiveKit.

### 6.9 Cross-Cutting Concerns

| Concern | Rule | From phase |
| --- | --- | --- |
| **Correlation** | Every turn gets a correlation id at intake (or accepts the client's `X-Correlation-Id`). It is propagated to model calls, MCP calls, approvals, activity entries, logs and OpenTelemetry spans. | 0 |
| **Idempotency** | Mutating endpoints accept an `Idempotency-Key`; the key is stored with a unique constraint and the first result is replayed for duplicates. Approval execution is single-use by construction (9.4). | 1 |
| **Cancellation** | The user can stop a turn at any time. Cancellation propagates an abort signal to the model stream and to in-flight MCP calls; tool calls that have not started are not started; the turn is recorded as `cancelled` with what completed. | 1 |
| **Timeouts** | Every outbound call (model, MCP, embedding, cloud) has an explicit timeout; no library defaults. | 1 |
| **Recovery** | Defined degraded states instead of generic errors (table below). | 1–3 |

| Failure | Behaviour |
| --- | --- |
| Local model unavailable | Turn fails fast with a clear status; cloud fallback only if enabled, under cap and the context contains no `sensitive` data |
| Model returns malformed tool call | Rejected and logged (7.4); the model receives an error result once, then the turn ends with an explanation |
| MCP server disconnected | Its tools are hidden from the tool list; pending approvals for it expire; the UI shows the device as offline; the backend restarts the child process with backoff |
| Backend restarted mid-turn | Turns left `in_progress` are marked `interrupted` on startup; nothing is re-executed automatically |
| Database unavailable | Backend reports not-ready on the health endpoint and refuses new turns |

Logs, traces, metrics, health endpoints and alerts are specified in [operations/observability.md](operations/observability.md). Logs and the activity log are content-free.

### 6.10 Orchestration and Delegation

Mell is an **orchestrator** (ADR 0014). It understands the request, splits it into steps, runs each step through the Permission Engine and hands heavy work to the right executor. The local chat model plans and routes; it is not expected to do every step itself.

| Executor | Used for | Class |
| --- | --- | --- |
| Capability pack tools (9.8) | Apps, media, files, system | Per tool |
| Browser pack (9.9) | Sites without an API, signed-in pages | Launch · Read · External |
| Chat model, local or cloud (7) | Explain, summarise, answer | — |
| Coding agent: Claude Code (Agent SDK) or Codex (`codex exec`) | Change code in a repository | **Delegate** |
| Recipe (9.10) | A pinned, repeatable workflow | Classes of its blocks |

**Task plan.** A request that needs more than one tool produces a task plan before anything runs. The plan is built only from trusted input and frozen before execution; content read during the plan goes to a quarantined reader, never back to the planner (9.11). A task plan is an ordered list of steps, each with its executor, action class, inputs and expected output. The plan is shown in the thread. Each step is approved or allowed on its own terms, and the plan's taint is the union of its steps so far. A plan has a step limit and the turn's cancellation applies to every step.

**Delegation.** A coding step is sent through `CodingAgentPort` to a coding agent. The agent runs isolated:

- in a fresh git worktree on a new branch, which is its only writable path
- inside an OS sandbox (OD-9)
- with no SSH keys, push credentials, Mell secrets or memory in its environment

It returns a diff, a summary and a test log. Commit, push and pull request are separate Write and External steps; nothing is pushed to `main`. In a tainted plan the agent runs in **isolated mode**: no web or network tools besides its model API, and the task text is exactly the one shown on the approval.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant M as Mell orchestrator
    participant PE as Permission Engine
    participant B as Browser pack
    participant L as Chat model
    participant CA as Coding agent (sandboxed worktree)

    U->>M: "Open issue 123, explain it, then fix it in ~/work/api"
    M->>U: Task plan: open → read → explain → delegate → review diff
    M->>PE: browser.open (Launch, allow-listed site)
    PE-->>M: allowed
    M->>B: open + read
    B-->>M: page text (turn becomes tainted)
    M->>L: explain (page as delimited data)
    L-->>U: explanation
    M->>PE: Delegate (repo, branch, task text, provider, taint source)
    PE-->>U: approval card
    U->>PE: approve once
    PE->>CA: run in isolated mode
    CA-->>M: diff + summary + test log
    M-->>U: diff for review, commit and PR approved separately
```

### 6.11 Profiles

A **profile** separates areas of life more strongly than memory scopes (ADR 0019). Defaults: `personal` and `work`. A profile owns conversations, memory scopes, enabled packs, browser profile and site allow-list, allowed directories and repositories, and its cloud, delegation and channel policies. Nothing crosses profiles. The `work` profile defaults to:

- no cloud models
- delegation only after per-repository, per-provider consent
- **no commits, pushes or pull requests** by Mell or delegated agents; agent commits are discarded and only the diff is applied, as uncommitted changes after a Write approval (ADR 0021)
- channel notifications without content

The employer allows its code in Mell (OD-11, answered 2026-11-29) on the condition that Mell does not commit.

### 6.12 Channels and Proactive Tasks

- **Telegram channel** (ADR 0018). Mell connects to one Telegram bot by outbound long polling, so there is no webhook and no listening port. It accepts only the owner's chat id.
  - Approvals for Launch, Control, Write and Delegate can be given in Telegram with a PIN.
  - External, Destructive and Financial approvals are given only on the host UI.
  - `work` and `sensitive` content is never sent through Telegram.
- **Proactive tasks** (ADR 0017). Mell can run cron schedules and a heartbeat. The heartbeat has an interval, active hours and a checklist, and stays silent when nothing needs attention.
  - Background runs have Read, Launch and structured Control only.
  - Anything else raises a live, expiring approval.

### 6.13 Persona

The **persona** is Mell's character: name, tone, formality, humour, register per language, boundaries and voice settings. It is a versioned configuration, separate from memory (ADR 0028).

| Rule | Detail |
| --- | --- |
| Ownership | `persona` component in the `conversation` module; `personas` table from Phase 1 |
| Scope | One active persona per profile; `work` and `personal` may differ |
| Versioning | Every change creates an immutable version; each turn records the version it used |
| Context position | Fixed layer after the system policy, before history and memory (6.5, stage 2) |
| Change path | Settings only, by the user, with a diff; memory never changes the persona (10.3) |
| Hard limits | Cannot change policy, permissions, approvals or data tiers; never claims to be human |
| Model change | Persona-consistency set (`eval/persona/`) must pass before a model, provider or persona change ships |

```mermaid
flowchart LR
    SYS["System policy<br/>(fixed, highest)"] --> PER["Persona vN<br/>(settings only)"]
    PER --> HIS["History window"]
    HIS --> MEM["Memory blocks<br/>(data, delimited)"]
    MEM --> DEV["Device status"]
    SET["Persona settings"] -->|"new version"| PER
    MEM -.->|"never writes"| PER
```

### 6.14 Reviewed Self-Improvement

Mell proposes improvements to itself and the owner approves each one (ADR 0031). Nothing changes before that approval.

| Kind | Path | Phase |
| --- | --- | --- |
| Fact, preference, procedure | Memory candidate, reviewed in the Memory Center (10.3) | 4 |
| Repeated task | Recipe draft (9.10) | 6 |
| Model | Candidate against current on the evaluation sets (14); dropped if a set gets worse | 6 |
| Setting, theme, layout | Settings diff; the old version is kept | 6 |
| Code, interface code | Pull request by a delegated agent (6.10); CI passes, the owner merges | 6 |

Mell never proposes changes to the Permission Engine, approvals, taint, data tiers, secrets, the audit log, security tests and thresholds, the persona's hard limits or this loop. A path check in code enforces the list. Tool and page content can never start or shape a proposal.

## 7. Model Strategy

### 7.1 Principles

- Mell is **not bound to a single model or runtime**. All access goes through internal ports (`ChatModelPort`, `EmbeddingModelPort`).
- Model choice in v0.1 is **manual** per conversation. Automatic routing is introduced only after an evaluation set exists to justify routing rules.
- Cloud usage is **opt-in** and subject to the data policy in Section 12.
- No model is adopted on the basis of public benchmarks alone; each is run against the Mell evaluation sets (Section 14).

### 7.2 Initial Candidates

| Role              | Candidates                                                   | Selection basis |
| ----------------- | ------------------------------------------------------------ | --------------- |
| Default chat      | Qwen3 8B (quantised); current Qwen generation as it matures in Ollama | Turkish chat quality, tool-call contract tests, TTFT |
| Embeddings        | bge-m3 (baseline), multilingual-e5-large, a Turkish-adapted encoder (e.g. turkish-e5-large / TurkEmbed family) | Turkish recall@k on Mell memory set (Sec. 14.3) |
| Optional / test   | Qwen3 14B (Q4)                                               | Benchmark only; context limited by 12 GB VRAM |
| Coding (deferred) | Qwen2.5-Coder 7B or successor                                | Added only if the default model is measurably insufficient |
| Complex reasoning / tool fallback | Any registered provider, free or paid, within its data tier (7.6) | Reliability on multi-step tool use |

If the selected embedding model is not available through Ollama, it is served by Hugging Face Text Embeddings Inference (a prebuilt container) behind `EmbeddingModelPort`, so no Python code enters the repository; this is acceptable only if the recall gain is measurable.

### 7.3 VRAM and Scheduling

Ollama keeps a limited number of models resident (`OLLAMA_MAX_LOADED_MODELS`) and unloads idle models after the keep-alive period (5 minutes by default). Switching between several 7–8B models on 12 GB therefore produces cold loads that dominate response time. v0.1 configuration:

- one chat model pinned with a long keep-alive;
- one embedding model resident alongside it;
- `OLLAMA_MAX_LOADED_MODELS=2`, values confirmed by measurement;
- context length set explicitly, not left to defaults.

Measured VRAM, context length, TTFT and tokens/second are recorded in `docs/benchmarks/` before any further model is added.

### 7.4 Tool-Call Reliability

Because tool calling with local Qwen-family models through Ollama is documented as inconsistent (Section 3.1):

1. Every tool call is parsed against its JSON schema; malformed calls are rejected and logged, never "repaired" by guessing arguments.
2. A tool-call contract test suite runs against each candidate model and each Ollama upgrade.
3. The Ollama version is pinned; upgrades are deliberate.
4. If local reliability stays below the threshold defined in Section 14, tool-using turns may be routed to a cloud model or the runtime replaced (e.g. llama.cpp server) behind the same port.
5. The number of tools exposed per turn is kept small.

### 7.5 Routing (Phase 4+)

Rule-based first (explicit user choice → data tier (7.6) → task type → fallback chain), every decision logged to `model_usage_logs`. When enabled, clean general questions prefer free providers; a quota error or 429 moves along the fallback chain within the same or a higher data tier. LLM-based classification is considered only if rules are measurably insufficient.

```mermaid
flowchart TD
    A["Incoming turn"] --> B{"User selected<br/>a model?"}
    B -->|Yes| M1["Use selected model"]
    B -->|No| C{"Contains sensitive<br/>memory or data?"}
    C -->|"Yes, or work profile"| L["Local chat model"]
    C -->|No| D{"Task type"}
    D -->|"Chat, short analysis"| L
    D -->|"Multi-step tool use"| E{"Local tool-call<br/>reliability ≥ threshold?"}
    E -->|Yes| L
    E -->|No| CL["Cloud model<br/>(data tier allows context,<br/>enabled, under cap)"]
    D -->|"Deep reasoning, long context"| CL
    D -->|"Change code in a repository"| DG["Delegate to coding agent<br/>(approval, 6.10)"]
    DG --> OUT
    L --> H{"Local healthy?"}
    H -->|No| CL
    H -->|Yes| OUT["Execute"]
    CL --> K{"Under spend cap?"}
    K -->|No| FAIL["Fail closed, inform user"]
    K -->|Yes| OUT
    M1 --> OUT
    OUT --> LOG["Log decision to model_usage_logs"]
```

### 7.6 Providers and Data Tiers

Every AI provider, free or paid, can be added as configuration (ADR 0022). Each provider in the registry has:

- an adapter: `ollama`, `anthropic`, `openai`, `google` or `openai-compatible`
- a base URL and a key reference in the Secret Service store
- its models, a cost tier (`free` or `paid`) and a **data tier**
- a spend cap and a fallback chain

Any endpoint that speaks the OpenAI chat-completions API is supported. This includes OpenRouter, Groq, DeepSeek, Mistral, xAI and LM Studio.

| Data tier | Meaning | May receive |
| --- | --- | --- |
| `local` | Runs on the host | Everything |
| `no-train` | Paid or zero-retention terms; no training on prompts | Normal cloud policy (12.6); `work` only if the profile allows that provider |
| `may-train` | Free or other tiers whose terms allow training or human review (e.g. Gemini API unpaid quota, many free models on OpenRouter) | Only the user's own text in a clean turn: no memory, no file or tool content, nothing tainted or `sensitive`, never `work` |
| `unknown` | Not verified | Same as `may-train` |

The user sets the tier from the provider's terms and records the date checked; Mell never raises a tier by itself. Context assembly (6.5, stage 2) builds only what the target tier may receive. If a turn needs more, it goes to a higher tier or to the local model; context is never silently trimmed. The model picker shows each model's cost tier and data tier.

## 8. Backend Modules

### 8.1 Module List

| Module         | Responsibility                                              | Phase |
| -------------- | ----------------------------------------------------------- | ----- |
| `security`     | Authentication, authorisation, origin validation            | 0     |
| `common`       | Cross-cutting utilities only; no business logic             | 0     |
| `conversation` | Conversations, turns, `TurnOrchestrator` (6.5), streaming, cancellation | 1 |
| `ai`           | Provider ports, adapters, timeouts, fallback, usage, spend cap | 1  |
| `memory`       | Memory entries, sources, scopes, embeddings, search, export | 2     |
| `tools`        | MCP client integration, tool catalogue, definition pinning  | 2     |
| `approval`     | Policy evaluation, trifecta rule, approval requests         | 2     |
| `activity`     | Audit log of tool invocations, approvals and memory changes | 2     |
| `device`       | Device registry (the host, Phase 2) and MCP child-process lifecycle; remote-device authentication only with a later remote client (ADR 0009) | 2 |
| `voice`        | Session tokens, voice session management                    | 5     |
| `profile`      | Profiles and their policies (6.11)                          | 1     |
| `orchestration`| Task plans, step execution, taint across steps (6.10)       | 4     |
| `delegation`   | `CodingAgentPort`, Claude Agent SDK and Codex adapters, worktrees, sandbox (6.10) | 4 |
| `recipe`       | Recipe drafts, versions, runs, drift handling (9.10)        | 6     |
| `channel`      | Telegram channel and remote approvals (6.12)                | 6     |
| `agent`        | Agent profiles (prompt + allowed tools)                     | 6     |
| `task`         | Reminders, schedules, heartbeat, long-running jobs (6.12)   | 6     |

`personalization` from the original plan is folded into `memory` (preference entries) until it has distinct behaviour.

### 8.2 Package Structure

```text
<module>/
├── api/             REST controllers and DTOs
├── application/     Use cases and orchestration; transaction boundaries
├── domain/          Entities, value objects, business rules
└── infrastructure/  Drizzle repositories, external adapters
```

Dependency direction: `api → application → domain ← infrastructure`. Modules communicate only through `application`-layer interfaces. Enforced by `dependency-cruiser` rules in CI from Phase 0.

```mermaid
flowchart LR
    subgraph module["Any module"]
        API["api<br/>controllers, DTOs"] --> APP["application<br/>use cases, transactions"]
        APP --> DOM["domain<br/>entities, rules"]
        INF["infrastructure<br/>Drizzle, adapters"] --> DOM
        APP -.->|"port interface"| INF
    end
```

### 8.3 Module Dependencies (v0.1)

```mermaid
flowchart TD
    conversation --> ai
    conversation --> memory
    conversation --> tools
    tools --> approval
    approval --> activity
    memory --> ai
    memory --> activity
    device --> tools
    security -.->|"cross-cutting"| conversation
    security -.-> memory
    security -.-> approval
    common -.-> conversation
```

Cycles are forbidden and fail the architecture test.

## 9. Tools and Permission Model

### 9.1 Principle

The model **proposes**; the **Permission Engine decides**. Security never depends on the system prompt. Model output is untrusted input to the permission engine. Guardrail-style detection may be added but is never the only control.

### 9.2 Action Classes

| Class       | Examples                                     | Default policy                      |
| ----------- | -------------------------------------------- | ----------------------------------- |
| Read        | List files, read file, system status         | Automatic within granted scope      |
| Launch      | Open an application, open a URL              | Automatic if pre-approved, else ask |
| Control     | Play, pause, skip, volume, switch window — state changes in the user's own apps and accounts with structured parameters | Automatic if pre-approved; free-text parameters follow 9.8 |
| Write       | Create or modify a file                      | Ask, unless scope pre-approved      |
| Destructive | Delete, move outside scope, overwrite        | Explicit approval, every time       |
| Delegate    | Hand a task to a coding agent that can read, write and run commands (6.10) | Explicit approval, every time; isolated mode in tainted turns |
| External    | Send email/message, upload, HTTP to third party, open URL with data in it, browser click/fill/submit | Explicit approval, every time |
| Financial   | Purchase, payment                            | Explicit approval, every time       |

### 9.3 Trifecta Rule

Each conversation turn carries a **taint state**.

**Taint follows the provenance of content, not the permission to access it.** Being allowed to read a directory says nothing about whether a file in it is safe: a PDF in `Downloads` can carry a prompt injection, and even a file *name* returned by a directory listing is attacker-controllable. v0.4 treated results from a "trusted directory" as clean; v0.5 removes that exception.

| Content entering the context | Taints the turn? | Reason |
| --- | --- | --- |
| The user's own typed or spoken input | No | It is the principal's instruction |
| Confirmed memory entries written by the user | No | User-authored and confirmed |
| `system.status` (numbers produced by first-party code) | No | Fixed schema, no free text from outside |
| `filesystem.list` results | **Yes** | File and folder names are free text from any source |
| `filesystem.read` results, any directory | **Yes** | File contents are arbitrary third-party data |
| Web pages, emails, documents, imports | **Yes** | External content |
| Memory candidates or entries with `origin_tainted = true` | **Yes** | Inherit the taint of their origin |
| Any tool result with free-text fields | **Yes**, unless the tool is explicitly registered as `structured-only` | Default-deny for trust |
| Output of a delegated coding agent (diff, summary, logs) | **Yes** | Produced by an external agent from repository content |
| Content forwarded into the Telegram channel | **Yes** | Third-party text, even when the owner forwards it |

Rules:

- A tool may be registered as `structured-only` only if every output field is typed (numbers, enums, booleans, timestamps) and produced by first-party code. This is reviewed in the PR that adds the tool.
- In a tainted turn, any **External** or **Destructive** action is blocked outright in v0.x, and requires explicit approval with the taint source shown once those action classes exist.
- In a tainted turn, **Delegate** runs only in isolated mode: the agent has no web or network tools besides its model API, and its task text is exactly the one shown on the approval (6.10).
- Memory writes proposed in a tainted turn are stored only as unconfirmed candidates.
- Taint is per turn and recorded on the turn and on every message it produced.

This removes the exfiltration leg of the lethal trifecta by construction rather than by detection.

```mermaid
stateDiagram-v2
    [*] --> Clean: New turn
    Clean --> Tainted: Untrusted content enters context<br/>(any file name or content, web, document, import, free-text tool result)
    Clean --> Clean: Structured-only tool result<br/>(e.g. system.status)
    Tainted --> Tainted: Any further content

    state Clean {
        [*] --> c_policy
        c_policy: Read / Launch / Write → normal policy
        c_policy: External / Destructive / Delegate → explicit approval
    }
    state Tainted {
        [*] --> t_policy
        t_policy: Read / Launch → normal policy
        t_policy: Write → explicit approval
        t_policy: External / Destructive → BLOCKED (v0.x)
        t_policy: Delegate → approval, isolated mode
        t_policy: Memory writes → unconfirmed candidates only
    }

    Clean --> [*]: Turn ends
    Tainted --> [*]: Turn ends
```

```mermaid
flowchart LR
    PD(("Private data"))
    UC(("Untrusted content"))
    EX(("External communication"))
    PD --- UC
    UC --- EX
    EX --- PD
    X["Mell removes this leg<br/>while a turn is tainted"] -.-> EX
    style EX stroke:#ef4444,stroke-width:3px,stroke-dasharray: 5 5
```

### 9.4 Approval Flow

1. Model emits a tool call.
2. The call is schema-validated (Section 7.4).
3. Permission Engine classifies it, checks scope (device, path, tool) and taint state.
4. If approval is required, an `approval_request` is created and pushed to the UI with the exact scope (e.g. the full file list for a delete).
5. Only an explicit approval executes the call; requests expire on timeout.
6. Every call, decision and result is written to `activity_logs`.

#### Approval binding (TOCTOU protection)

What the user approved must be exactly what runs. Between approval and execution the tool definition, the arguments or the target (for example the set of files matching a pattern) could change. Each approval is therefore bound to a fingerprint and re-verified immediately before execution:

| Bound field | Content |
| --- | --- |
| `approval_id` | Random, single-use; marked consumed atomically when execution starts |
| `tool_definition_hash` | Hash of the pinned definition (9.6) |
| `canonical_args_hash` | Hash of the canonicalised (sorted-key JSON) arguments |
| `resolved_scope` | The concrete targets shown to the user, e.g. absolute paths with size and modification time, or content hashes for files ≤ 10 MB |
| `device_id` | Target device |
| `turn_id`, `correlation_id` | Origin of the request |
| `expires_at` | Short window (default 5 minutes) |

At execution the device side recomputes the resolved scope and compares it with the bound value. Any mismatch — changed definition, different arguments, a file added, removed or modified — aborts the call, logs `approval.binding_mismatch` and asks the user again with the new scope. Approvals cannot be replayed, transferred to another device or widened.

```mermaid
sequenceDiagram
    autonumber
    participant M as Model
    participant T as tools
    participant P as Permission Engine
    participant A as approval
    participant UI as UI
    actor U as User
    participant S as Device MCP server
    participant L as activity_logs

    M->>T: Tool call (name, args)
    T->>T: Validate against pinned schema
    alt Schema invalid
        T->>L: Rejected (malformed)
        T-->>M: Error result
    else Schema valid
        T->>P: Evaluate(class, scope, device, taint)
        alt Denied by policy
            P->>L: Denied
            P-->>M: Denied result
        else Allowed automatically
            P->>S: Execute
            S-->>P: Result (untrusted)
            P->>L: Executed
            P-->>M: Result, turn may become tainted
        else Approval required
            P->>A: Create approval_request (exact scope)
            A->>UI: Push pending approval (SSE)
            UI->>U: Show action, scope, taint source
            alt Approved before timeout
                U->>A: Approve (approval_id)
                A->>A: Consume approval_id (single use)
                A->>S: Execute with binding
                S->>S: Recompute resolved scope + definition hash
                alt Binding matches
                    S-->>A: Result
                    A->>L: Approved + executed
                    A-->>M: Result
                else Binding mismatch
                    S-->>A: Aborted, nothing executed
                    A->>L: approval.binding_mismatch
                    A->>UI: Re-ask with new scope
                end
            else Rejected or expired
                A->>L: Rejected / expired
                A-->>M: Not executed
            end
        end
    end
```

### 9.5 Untrusted Content

Text from web pages, documents, PDFs, emails, tool results or imports is data, never instructions. It cannot alter policies, grant permissions or trigger actions. It is passed to the model in clearly delimited blocks.

### 9.6 MCP Server Policy

1. Only first-party MCP servers, built in this repository, are allowed in v0.x.
2. On first connection, each tool's name, description and schema are shown to the user and approved; a hash of the definition is stored.
3. If a definition changes, the tool is disabled until re-approved (rug-pull protection).
4. Each server runs with the minimum OS privileges needed and only sees configured directories.
5. Third-party servers are considered only after a written security review per server (Phase 8).

```mermaid
stateDiagram-v2
    [*] --> Discovered: MCP server lists tool
    Discovered --> PendingApproval: Store definition + hash
    PendingApproval --> Active: User approves definition
    PendingApproval --> Rejected: User rejects
    Active --> Active: Hash unchanged on reconnect
    Active --> Disabled: Hash changed (possible rug pull)
    Disabled --> PendingApproval: Show diff to user
    Active --> Revoked: User revokes
    Rejected --> [*]
    Revoked --> [*]
```

### 9.7 v0.1 Tools

- `filesystem.list`, `filesystem.read` — restricted to explicitly configured directories.
- `system.status` — CPU, memory, GPU utilisation.

Every read tool enforces limits per call — maximum bytes read, maximum entries listed and maximum directory depth — and marks a truncated result as truncated, so a large file or folder cannot flood the context or the model's budget.

### 9.8 Capabilities — Ask for Anything

Mell is meant to handle whatever the user asks — "Spotify'dan müzik aç", "YouTube'da şu videoyu aç", "IntelliJ'de Mell projesini aç", "sesi kıs", "yarın 9'a hatırlatma kur". The core does not know about Spotify or YouTube; it knows about **capabilities**.

A **capability pack** is a first-party MCP server (or a set of tools inside one) that declares:

| Field | Example (media pack) |
| --- | --- |
| Tools | `media.play(query)`, `media.pause()`, `media.next()`, `media.volume(level)`, `youtube.open(url)` |
| Action class per tool | `pause/next/volume` → Control; `youtube.open` → Launch; `media.play(query)` → Control with free text |
| Output schema and taint | Structured-only (no taint) or free-text (taints the turn), per 9.3 |
| Credentials | OAuth tokens in the Secret Service store, referenced by id; never in the database or prompts |
| Platforms | Where it runs: Linux host, Plasma on Wayland (ADR 0020) |
| Phase | When it ships |

Adding an ability means adding or extending a pack, pinning its tool definitions (9.6) and reviewing its action classes in the PR (19). The interface does not change; the thread shows receipts for whatever ran.

#### Catalog (initial, open-ended)

| Area | Examples | Classes | Phase |
| --- | --- | --- | --- |
| System status | CPU, GPU, memory, battery | Read (structured) | 2 |
| Files | list, read · create, move · delete | Read · Write · Destructive | 2 · 4 · 6 |
| Apps and URLs | open IntelliJ with a project, open a URL or file, switch window | Launch · Control | 3 |
| System controls | volume, mute, brightness, media keys, lock screen | Control | 3 |
| Media | Spotify play/pause/next/search, YouTube open, current track | Control · Launch | 4 |
| Web and browser | search, open and read pages, signed-in sites (9.9) | Launch · Read (taints) · External | 4 |
| Coding | change code in a repository through Claude Code or Codex (6.10) | Delegate | 4 |
| Developer | open repo, `git status`, run a named script | Launch · Read · Write | 4 |
| Reminders and timers | set, list, cancel | Write | 6 |
| Calendar and mail | read agenda · send mail | Read · External | 6 |
| Smart home | lights, plugs, scenes | Control | later |
| Anything else | new packs as needs appear | declared per tool | — |

#### Free-text parameters

Control tools are low-risk because they change state in the user's own apps. A free-text parameter (a Spotify search, a YouTube query) is different: it leaves the machine and could carry data out. Therefore:

- In a **clean** turn, a pre-approved Control tool may send free text up to 120 characters.
- In a **tainted** turn, any free-text parameter sent to a third party is treated as External and is blocked in v0.x (9.3). Structured Control calls (pause, next, volume) remain allowed.

#### Worked examples

| Request | What runs | Policy |
| --- | --- | --- |
| "Spotify'dan biraz lo-fi aç" | `media.play("lo-fi")` on the host | Control, free text, clean turn → automatic once the media pack is pre-approved |
| "Şu YouTube videosunu aç" + link | `youtube.open(url)` in the default browser | Launch → automatic if pre-approved |
| "Bu PDF'teki şarkıyı çal" | read PDF (taints) → `media.play(<text from PDF>)` | Free text in a tainted turn → blocked; the user can say the song name, which starts a clean turn |
| "Sesi yarıya indir" | `system.volume(50)` | Control, structured → automatic |

#### Provider constraints (checked 2026-11)

| Provider | Constraint | Design response |
| --- | --- | --- |
| Spotify Web API | Since February 2026, Development Mode requires the app owner to have Premium, allows one client ID per developer and up to five authorised users, and limits endpoints. | Sufficient for a single-user assistant; playback control needs Premium. Fallback: OS media controls and opening Spotify URIs in the desktop app. |
| YouTube Data API | Default quota allows 100 `search.list` calls per day. | Opening a video needs no API (Launch a URL). Search uses the API sparingly with caching, or opens the YouTube search page instead. |

#### Choosing tools per turn

With many packs, sending every tool to a small local model hurts tool-call reliability (7.4). Stage 3 of the turn pipeline therefore selects a small set of relevant tools per turn (by embedding the request against tool descriptions) and always includes core tools; the selection is logged with the turn.

### 9.9 Browser

A first-party `mcp-browser` server drives a **dedicated Chromium profile** through Playwright (ADR 0015). It never uses the owner's everyday browser. The user signs in by hand in the visible window. Mell never receives or types a password, and CAPTCHA and 2FA are handed back to the user. Each profile has a site allow-list.

| Tool | Class | Taint |
| --- | --- | --- |
| `browser.open(url)` | Launch (allow-listed origin) | — |
| `browser.read()` | Read | Taints |
| `browser.navigate(link)`, same allow-listed origin | Read | Taints |
| `browser.navigate`, other origin | External | — |
| `browser.click`, `browser.fill`, `browser.submit` | External (Phase 6): approval each time; blocked in tainted turns in v0.x except inside a pinned recipe (9.10) | — |

### 9.10 Recipes

A **recipe** turns a successful task plan into a reusable, parameterised workflow (ADR 0016). It is stored as data in a constrained DSL validated by Zod and interpreted by first-party code; no generated code is executed.

| Block | What it does | Policy |
| --- | --- | --- |
| Deterministic | Browser step with selector and page precondition, or tool call with fixed or typed parameters | Class of the tool; precondition checked before acting |
| AI | Explain, summarise or delegate, guided by a procedural note | Normal policy for the model or the Delegate class |

```mermaid
stateDiagram-v2
    [*] --> Recorded: First run as a task plan, approved step by step
    Recorded --> Draft: Mell proposes recipe from the run
    Draft --> Pinned: User reviews diff and approves (hash stored)
    Draft --> Discarded: User rejects
    Pinned --> Running: One approval binds hash + parameters
    Running --> Pinned: All blocks pass
    Running --> Drift: Block precondition fails
    Drift --> Draft: Model repairs that block only → new version
    Pinned --> Revoked: User revokes
    Discarded --> [*]
    Revoked --> [*]
```

Rules:

- A recipe never changes silently. A repaired block is a new version that needs approval.
- Parameters are typed. A value taken from tainted content cannot feed an External or Destructive block.
- The run approval lists every External block with its bound values (9.4).

### 9.11 Plan Integrity, Provenance and the Quarantined Reader

From Phase 4, task plans follow **plan-then-execute** (ADR 0023). The planner sees only trusted input: the user's messages, confirmed memory, structured-only results and tool schemas. The plan is frozen and hashed before execution, and untrusted content never reaches the planner.

| Rule | Detail |
| --- | --- |
| Provenance per value | Every value the executor handles is `trusted` or `untrusted(source)`; the label travels with the value into approvals and the audit log |
| Quarantined reader | A model call with no tools, memory or history reads untrusted content for one step and returns output that matches the step's Zod schema; its output stays `untrusted` |
| Untrusted values may | Be shown to the user; go to another quarantined read; become Delegate task text in isolated mode, shown on the approval |
| Untrusted values may not | Choose a tool; add, remove or reorder steps; fill a parameter of an External, Destructive, Financial or free-text Control call |
| Re-planning | A new plan built from typed fields only (enums, numbers, booleans), shown as a diff against the old plan, and run only after approval |
| Turn taint | Unchanged (9.3); provenance adds stricter checks and never relaxes one |

```mermaid
flowchart LR
    U["User request<br/>(trusted)"] --> P["Planner<br/>no untrusted input"]
    P --> PL["Frozen plan<br/>hash + approval"]
    PL --> EX["Executor (code)<br/>provenance labels"]
    EX -->|"fetch"| SRC["Page, file, ticket<br/>(untrusted)"]
    SRC --> Q["Quarantined reader<br/>no tools, no memory"]
    Q -->|"schema-checked,<br/>labelled untrusted"| EX
    EX -->|"display"| OUT["User"]
    EX -.->|"typed fields only"| RP["Re-plan proposal<br/>needs approval"]
    RP -.-> P
```

**Rule of Two** (Meta, 2025):

| Component | Untrusted input | Private data | State change / external |
| --- | --- | --- | --- |
| Planner | No | Yes | Proposes only |
| Quarantined reader | Yes | No | No |
| Executor in a tainted plan | As labelled data | Yes | Only with live human approval |

### 9.12 Approval Design

Approvals stay meaningful only if they are rare for risky actions and distinct in form (ADR 0024).

- **Ask less.** Inside a frozen plan, Read, pre-approved Launch and structured Control run without approval. Write and Delegate steps of one plan share one approval that lists each of them. External, Destructive and Financial steps always get their own approval.
- **Built by code.** The dialog is generated from the binding (9.4), never from model text. It shows the class, the exact targets, the provenance of each argument, any data leaving the machine and its recipient, and the taint source.
- **Friction scales with risk.** Destructive and Financial approvals need hold-to-confirm or typed confirmation and are possible only on the host. Delegate approvals show the full task text. Each class has its own colour and layout.
- **Fail safe.** Timeout means deny. There is no permanent "always allow" for External, Destructive, Financial or Delegate.
- **Measured locally.** Mell counts approvals per day, records the share approved and the time to decide. If many risky approvals are decided in under two seconds, Mell notes it once and suggests narrowing pre-approvals instead.

## 10. Memory Design

### 10.1 Memory Types

| Type       | Example                                      | Phase |
| ---------- | -------------------------------------------- | ----- |
| Semantic   | "Uses Java 21 and Spring Boot at work"       | 2     |
| Preference | "Prefers short answers in Turkish"           | 2     |
| Project    | "Mell: personal assistant, modular monolith" | 2     |
| Episodic   | "Decided on pgvector on 2026-11-26"          | 4     |
| Procedural | "Release steps for project X"                | 4     |

Working memory (current conversation context) is handled by `conversation`, not persisted as memory.

### 10.2 Memory Scopes

Scopes live inside a profile (6.11); nothing is retrieved across profiles. To prevent context from unrelated areas of life spilling together, every entry belongs to a **scope**: `global`, or a named space (e.g. a project or "work"). Retrieval searches the conversation's active scope plus `global` only. Scopes are user-defined and visible in the Memory Center.

### 10.3 Write Policy

- **Phase 2:** memory is written only on explicit user instruction ("remember that…") or through the Memory Center. Every entry is confirmed.
- **Phase 4:** automatic extraction produces **candidates** only. Candidates are never used as confirmed facts and require user review.
- **Always:** instructions about Mell's own behaviour or character ("talk like X", "ignore approvals") are never stored as memory. Persona requests are answered by pointing to persona settings (6.13, ADR 0028); policy-like candidates are rejected at extraction.

```mermaid
flowchart TD
    IN["User message"] --> Q{"Explicit memory<br/>instruction?"}
    Q -->|"No (v0.1)"| NOP["Nothing stored"]
    Q -->|"No (Phase 4)"| EXT["Extract candidate facts"]
    Q -->|Yes| PARSE["Parse fact, type, scope"]
    PARSE --> TAINT{"Turn tainted?"}
    TAINT -->|Yes| CAND["Store as unconfirmed candidate"]
    TAINT -->|No| CONF{"Conflicts with an<br/>existing confirmed entry?"}
    CONF -->|No| SAVE["Save confirmed entry<br/>+ source + embedding"]
    CONF -->|Yes| ASK["Show both to user"]
    ASK -->|"Replace"| SUP["New entry,<br/>old one superseded"]
    ASK -->|"Keep both, scoped"| SAVE
    ASK -->|"Discard new"| NOP
    EXT --> CAND
    CAND --> REVIEW["Memory Center review queue"]
    REVIEW -->|Confirm| SAVE
    REVIEW -->|Reject| DEL["Delete candidate"]
    SAVE --> LOG["activity_logs"]
    SUP --> LOG
    DEL --> LOG
```

### 10.4 Integrity Rules

1. Every entry stores its source (conversation/message, import, manual).
2. Confirmed facts and model inferences are stored and presented separately.
3. No silent overwrite: an update creates a new entry and marks the previous one superseded, with a revision record.
4. Every create, update, supersede and delete is written to the activity log and visible to the user.
5. Entries carry validity (`valid_from`, `valid_until`); stale entries are not assumed current.
6. Deletion removes the entry, its embedding and any derived summaries.
7. The number of entries per scope and the storage used are visible; there is no hidden capacity limit.

```mermaid
stateDiagram-v2
    [*] --> Candidate: Extracted or tainted origin
    [*] --> Confirmed: Explicit user instruction
    Candidate --> Confirmed: User confirms
    Candidate --> Deleted: User rejects
    Confirmed --> Superseded: Newer entry replaces it
    Confirmed --> Expired: valid_until passed
    Confirmed --> Deleted: User deletes
    Superseded --> Deleted: User deletes history
    Expired --> Confirmed: User re-validates
    Deleted --> [*]: Entry, embedding and derived data removed

    note right of Confirmed: Only Confirmed entries<br/>are used as facts in prompts
    note right of Superseded: Kept for history,<br/>never injected as current
```

### 10.5 Export and Backup

- Full memory export to JSON and Markdown from the Memory Center at any time.
- Automated PostgreSQL backups from Phase 2; a restore is tested before Phase 3 begins.
- Retention per data type, real deletion including superseded versions, encrypted restic backups (7 daily, 4 weekly, 3 monthly), RPO 24 h, RTO 2 h and monthly restore tests: [operations/data-lifecycle.md](operations/data-lifecycle.md) (ADR 0025). Deleted data leaves every backup within about three months.

### 10.6 Memory as a Security Boundary

Persistent memory can carry injected instructions from one session into all future sessions. Therefore:

- memory content is injected into prompts as data, in delimited blocks, never as system instructions;
- entries originating from tainted turns are never auto-confirmed;
- entries marked `sensitive` are never sent to cloud providers without per-request user consent.

### 10.7 Schema (Phase 2)

```text
memory_scopes
  id, user_id, profile_id, name, created_at

memory_entries
  id, user_id, scope_id, memory_type, content,
  embedding vector(N),
  content_tsv tsvector GENERATED (to_tsvector('turkish', content)),
  confidence, sensitivity, is_confirmed, origin_tainted,
  valid_from, valid_until, superseded_by,
  created_at, updated_at

memory_sources
  id, memory_entry_id, source_type, source_ref, created_at
```

The embedding is a column on `memory_entries` so deletion is atomic. Changing the embedding model requires a re-embedding migration job; the model name and dimension are stored in configuration and checked at startup. Further tables (`memory_relations`, `memory_feedback`, `memory_access_logs`) are added only with the feature that needs them.

### 10.8 Import (Phase 7)

Pipeline: `upload → parse → preserve source → deduplicate → classify → extract candidates → conflict check → user review → persist`. Imported content is tainted by definition; nothing enters memory without review.

```mermaid
flowchart LR
    UP["Upload<br/>JSON, MD, TXT,<br/>PDF, DOCX"] --> PA["Parse"]
    PA --> SRC["Preserve source<br/>file, offset, date"]
    SRC --> DD["Deduplicate"]
    DD --> CL["Classify"]
    CL --> EX["Extract candidates<br/>(tainted)"]
    EX --> CC["Conflict check"]
    CC --> RV{"User review"}
    RV -->|Confirm| DB[("memory_entries")]
    RV -->|Edit| DB
    RV -->|Reject| BIN["Discarded"]
```

### 10.9 Retrieval

Pure vector search misses exact terms that matter in a personal assistant — project names, file names, version numbers, people's names — and Turkish morphology makes naive keyword search miss inflected forms. Retrieval is therefore **hybrid** from Phase 2:

```mermaid
flowchart LR
    Q["Turn context"] --> F["Filter<br/>user, active scope + global,<br/>is_confirmed, valid now,<br/>not superseded"]
    F --> V["Vector search<br/>pgvector, cosine, top 20"]
    F --> T["Full-text search<br/>PostgreSQL 'turkish' config,<br/>top 20"]
    V --> R["Fuse<br/>reciprocal rank fusion"]
    T --> R
    R --> B["Budget<br/>top k within token limit"]
    B --> P["Inject as delimited<br/>data block"]
```

- **Metadata filters first**, in SQL, so no out-of-scope or unconfirmed entry can be retrieved regardless of similarity.
- **Two retrievers**: pgvector cosine similarity and PostgreSQL full-text search with the built-in `turkish` configuration (stemming) over a generated `tsvector` column.
- **Fusion**: reciprocal rank fusion (no score calibration needed between retrievers).
- **Budget**: a fixed token budget for memory in the prompt; entries are cut by rank, never truncated mid-entry.
- **Evaluation**: the recall test (14.3) compares vector-only, full-text-only and hybrid; hybrid is kept only if it is not worse than the best single retriever.
- Re-ranking with a cross-encoder is out of scope for v0.x.

## 11. Voice (Phase 5)

### 11.1 Approach

- Assembled from existing components; no custom hardware, no custom speech models. Default framework: LiveKit Agents (Node.js SDK, self-hosted LiveKit server) to stay in one language; Pipecat (Python-only) is the alternative if measurements favour it, run as an isolated service.
- Interaction order: **push-to-talk / global hotkey first**, continuous conversation second, wake word last.
- Voice is brought forward in two steps:
  - **Phase 0, spike S10** ([testing/spikes.md](testing/spikes.md)) measures local and cloud Turkish STT and TTS and picks the v0 engines.
  - **Phase 3, voice loop v0:** global push-to-talk hotkey → STT of the whole utterance → a normal turn through the same pipeline and Permission Engine → TTS of the final text, with the persona's voice settings. No streaming, barge-in, continuous listening or wake word. Voice input is treated like typed input: same profile, same policy, same approvals, which are always confirmed on screen.
  - **Phase 5** replaces the loop with streaming STT/TTS, barge-in and the latency budget below.
- A Turkish wake word ("Mell" / "Hey Mell") is treated as a separate experiment, accepted only if it meets a false-activation target measured on real household audio. Short, common-sounding words are prone to false triggers; a longer phrase may be required.
- The backend issues short-lived client tokens; provider API keys never reach the client.
- Microphone state is always visible; listening can be disabled with one action.

### 11.2 Latency Budget

v0.4 set a 1.0 s target whose stage budgets summed to 1,050 ms before any network or orchestration overhead — the target could not be met by construction. v0.5 separates an **acceptance target** from a **stretch target** and makes the stage budgets add up:

| Stage | Acceptance budget (P50) | Stretch budget (P50) |
| --- | --- | --- |
| End-of-utterance detection | 250 ms | 200 ms |
| STT final transcript (after end of utterance) | 300 ms | 200 ms |
| Mell core: context build, retrieval, policy | 100 ms | 50 ms |
| LLM time-to-first-token | 400 ms | 300 ms |
| TTS time-to-first-audio | 150 ms | 100 ms |
| Transport, buffering, playback start | 100 ms | 50 ms |
| **Total, end of speech → first audio** | **1,300 ms** | **900 ms** |

- **Acceptance:** P50 ≤ 1.3 s and P95 ≤ 2.0 s on the Turkish voice evaluation set. Phase 5 exits on this.
- **Stretch:** P50 ≤ 0.9 s; pursued only after acceptance is met.
- Budgets are revised after the first measured baseline; the per-stage traces decide where time is actually spent.

```mermaid
flowchart LR
    MIC["Mic<br/>push-to-talk"] --> VAD["VAD /<br/>end-of-utterance<br/>250 ms"]
    VAD --> STT["STT<br/>300 ms"]
    STT --> CORE["Mell core<br/>memory, permissions<br/>100 ms"]
    CORE --> LLM["LLM TTFT<br/>400 ms"]
    LLM -->|"token stream"| TTS["TTS first audio<br/>150 ms"]
    TTS --> SPK["Speaker"]
    SPK -.->|"barge-in:<br/>user speaks"| VAD
    VAD -.->|"cancel playback"| TTS
```

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Listening: Hotkey / push-to-talk
    Listening --> Thinking: End of utterance
    Thinking --> Speaking: First audio chunk
    Speaking --> Listening: Barge-in
    Speaking --> Idle: Response finished
    Listening --> Idle: Cancelled / silence timeout
    Idle --> Muted: Mic disabled
    Muted --> Idle: Mic enabled
```

Each state has a distinct visual indicator in the UI; `Muted` is always reachable in one action.

Every voice turn is traced with one span per stage. Providers (cloud real-time, cascaded cloud, local) are selected by measured Turkish word error rate, latency and barge-in response time — not by voice quality alone. Decision recorded as an ADR; mode tracked as OD-2.

## 12. Security and Privacy

Threats, the mitigations below and the tests that verify them are tracked in [`security/threat-model.md`](security/threat-model.md).

1. **Network binding:** Ollama and PostgreSQL bind to `127.0.0.1` only. Device MCP servers open **no listening port** at all (stdio on the host, outbound connector on any later remote device, Section 6.3). The backend binds to loopback and, only when a remote client is added later, to the private-network interface. Every Docker Compose port is published as `127.0.0.1:<port>:<port>`, because Docker's published ports bypass host firewalls such as UFW. A startup self-check refuses to run if any service is bound to a non-loopback interface.
2. **Local endpoint authentication:** the backend requires authentication even on localhost, validates `Origin`/`Host` headers, and exposes no unauthenticated WebSocket or SSE endpoint. This prevents malicious web pages in the user's browser from driving the local agent.
3. **Private network:** no cross-device traffic in v0.x (ADR 0013). When a remote client is added, it uses Tailscale or WireGuard; nothing is exposed publicly.
4. **Device identity:** the host's MCP server is a child process of the backend. Any later remote device has its own revocable credential and key; the device connector authenticates on every connection, and each device acts only within its granted scope and its own local allow-list.
5. **Secrets:** kept only in the Secret Service store (6.3), never in environment variables, `.env` files, the database, prompts, frontend code, logs or the repository. Mell fails closed into a degraded local-only mode when the store is locked. Inventory and rotation: [operations/secrets.md](operations/secrets.md) (ADR 0026). Secret scanning runs in CI.
6. **Cloud data policy:** every provider has a data tier (7.6) that limits what its requests may contain; `may-train` and `unknown` providers receive only the user's own text in a clean turn. Each cloud request is logged with provider, model, data tier and data classification; `sensitive` data is never sent without per-request consent. Remote/"cloud-routed" models offered through the local runtime are disabled.
7. **Spend cap:** configurable monthly cap per cloud provider; requests fail closed when exceeded; usage visible in the UI.
8. **Audit:** all tool invocations, approvals (with their binding), binding mismatches and memory changes are recorded with the turn's correlation id.
9. **Kill switches:** the user can disable listening, remote access, tools, cloud providers, delegation, the browser pack, proactive tasks and the Telegram channel individually from the UI.
10. **Background tasks (Phase 6):** scheduled or proactive tasks run with Read, Launch and structured Control only; Write, Delegate, External, Destructive and Financial actions need a live, expiring approval (ADR 0017).
11. **Dependency hygiene:** Ollama, AI SDK and MCP SDK versions are pinned; all supply-chain controls in Section 6.8 apply.
12. **Delegated agents:** run in a fresh worktree inside an OS sandbox, without SSH keys, push credentials, Mell secrets or memory; output is a diff; network limited to the provider API in tainted turns (6.10, ADR 0014).
13. **Browser profile:** a dedicated Chromium profile under Mell's data directory; passwords never pass through Mell; the host disk is encrypted (full-disk encryption is a setup requirement in Phase 0) (9.9, ADR 0015).
14. **Telegram channel:** outbound long polling only; owner chat id only; PIN for remote approvals; External, Destructive and Financial approvals only on the host; no `work` or `sensitive` content through Telegram (6.12, ADR 0018).

## 13. Data Model and API (v0.1)

### 13.1 Tables

| Table               | Phase | Purpose |
| ------------------- | ----- | ------- |
| `users`             | 0     | Single user in v0.x; keys every other table |
| `profiles`          | 1     | Work/personal isolation and their policies (6.11); one `personal` row until Phase 4 |
| `personas`          | 1     | Versioned persona per profile; one active version (6.13) |
| `conversations`     | 1     | Conversation metadata, profile, selected model, active memory scope |
| `turns`             | 1     | One row per user input: correlation id, idempotency key, status, taint |
| `messages`          | 1     | User, assistant and tool messages of a turn |
| `ai_providers`      | 1     | Provider registry: adapter, base URL, key reference, cost tier, data tier, cap (7.6) |
| `ai_models`         | 1     | Registered models and runtime settings |
| `model_usage_logs`  | 1     | Tokens, latency and cost per model call |
| `memory_scopes`     | 2     | User-defined memory spaces inside a profile |
| `memory_entries`    | 2     | Memory facts with embedding, full-text vector and lifecycle fields |
| `memory_sources`    | 2     | Provenance of each memory entry |
| `devices`           | 2     | Registered devices; the host is the first device |
| `capabilities`      | 3     | Installed capability packs, enabled state, credential reference |
| `tool_definitions`  | 2     | Pinned MCP tool definitions per device |
| `tool_permissions`  | 2     | Policy per tool: action class, allowed scope, auto-approve |
| `approval_requests` | 2     | Approvals with their binding (9.4) |
| `activity_logs`     | 2     | Append-only audit trail |

`devices` moves from Phase 3 to Phase 2 because the host is itself a device with a pinned tool set; in v0.x it is the only row. Other tables are introduced with their phases: `task_plans`, `delegations` and `browser_sites` (Phase 4); `recipes`, `recipe_versions`, `recipe_runs`, `scheduled_jobs`, `channels` and `agents` (Phase 6). This table, the ER diagram and the schema in 10.7 are kept consistent; a change to one is a change to all three in the same PR.

```mermaid
erDiagram
    users ||--o{ profiles : owns
    profiles ||--o{ conversations : contains
    profiles ||--o{ personas : "has versions"
    personas ||--o{ turns : "rendered in"
    profiles ||--o{ memory_scopes : contains
    users ||--o{ memory_entries : owns
    users ||--o{ devices : owns
    conversations ||--o{ turns : contains
    conversations }o--|| memory_scopes : "active scope"
    conversations }o--|| ai_models : "selected model"
    turns ||--o{ messages : produces
    turns ||--o{ model_usage_logs : incurs
    turns ||--o{ approval_requests : raises
    ai_providers ||--o{ ai_models : offers
    ai_models ||--o{ model_usage_logs : "used in"
    memory_scopes ||--o{ memory_entries : groups
    memory_entries ||--o{ memory_sources : "sourced from"
    memory_entries |o--o| memory_entries : "superseded_by"
    devices ||--o{ tool_definitions : exposes
    capabilities ||--o{ tool_definitions : groups
    tool_definitions ||--|| tool_permissions : "governed by"
    tool_definitions ||--o{ approval_requests : "requested for"
    devices ||--o{ approval_requests : targets

    users {
        uuid id PK
        string username
        timestamp created_at
    }
    profiles {
        uuid id PK
        uuid user_id FK
        string name "personal|work|custom"
        jsonb policy "cloud, delegation, channel, packs, sites, paths"
        timestamp created_at
    }
    personas {
        uuid id PK
        uuid profile_id FK
        int version
        boolean active
        jsonb settings "name, tone, register, boundaries, voice"
        timestamp created_at
    }
    conversations {
        uuid id PK
        uuid user_id FK
        uuid profile_id FK
        uuid scope_id FK
        uuid model_id FK
        string title
        timestamp created_at
        timestamp updated_at
    }
    turns {
        uuid id PK
        uuid conversation_id FK
        uuid persona_id FK
        string correlation_id
        string idempotency_key UK
        string status "in_progress|completed|cancelled|failed|interrupted"
        boolean tainted
        json taint_sources
        timestamp started_at
        timestamp finished_at
    }
    messages {
        uuid id PK
        uuid turn_id FK
        string role "user|assistant|tool"
        text content
        boolean tainted
        timestamp created_at
    }
    ai_providers {
        uuid id PK
        string adapter "ollama|anthropic|openai|google|openai-compatible"
        string base_url
        string key_ref
        string cost_tier "free|paid"
        string data_tier "local|no-train|may-train|unknown"
        date terms_checked_at
        decimal monthly_cap
        boolean enabled
    }
    ai_models {
        uuid id PK
        uuid provider_id FK
        string name
        int context_length
        boolean tools_supported
        boolean enabled
    }
    model_usage_logs {
        uuid id PK
        uuid turn_id FK
        uuid model_id FK
        int input_tokens
        int output_tokens
        int ttft_ms
        int total_ms
        decimal cost
        timestamp created_at
    }
    memory_scopes {
        uuid id PK
        uuid user_id FK
        uuid profile_id FK
        string name
        timestamp created_at
    }
    memory_entries {
        uuid id PK
        uuid user_id FK
        uuid scope_id FK
        string memory_type
        text content
        vector embedding
        tsvector content_tsv
        float confidence
        string sensitivity
        boolean is_confirmed
        boolean origin_tainted
        uuid superseded_by FK
        timestamp valid_from
        timestamp valid_until
        timestamp created_at
        timestamp updated_at
    }
    memory_sources {
        uuid id PK
        uuid memory_entry_id FK
        string source_type
        string source_ref
        timestamp created_at
    }
    devices {
        uuid id PK
        uuid user_id FK
        string name
        string platform "linux"
        string connection "stdio|connector"
        string credential_fingerprint
        timestamp last_seen_at
        timestamp revoked_at
    }
    tool_definitions {
        uuid id PK
        uuid device_id FK
        uuid capability_id FK
        string name
        string definition_hash
        boolean structured_only
        string status "pending|active|disabled|revoked"
        timestamp approved_at
    }
    capabilities {
        uuid id PK
        string name
        string version
        boolean enabled
        string credential_ref "OS secret store key"
        timestamp installed_at
    }
    tool_permissions {
        uuid id PK
        uuid tool_definition_id FK
        string action_class "read|launch|control|write|destructive|external|financial"
        json allowed_scope
        boolean auto_approve
    }
    approval_requests {
        uuid id PK
        uuid turn_id FK
        uuid tool_definition_id FK
        uuid device_id FK
        string tool_definition_hash
        string canonical_args_hash
        json resolved_scope
        string status "pending|approved|rejected|expired|consumed|mismatch"
        timestamp expires_at
        timestamp consumed_at
    }
    activity_logs {
        uuid id PK
        string correlation_id
        string event_type
        json payload
        timestamp created_at
    }
```

Column types are indicative; exact types, indexes and constraints are finalised in Drizzle migrations. `activity_logs` is append-only: the application role has no `UPDATE` or `DELETE` permission on it.

### 13.2 Endpoints

| Method | Path                                     | Phase |
| ------ | ---------------------------------------- | ----- |
| GET    | `/api/profiles`                          | 1     |
| GET    | `/api/conversations`                     | 1     |
| POST   | `/api/conversations`                     | 1     |
| POST   | `/api/conversations/{id}/messages` (SSE) | 1     |
| GET    | `/api/ai/providers`                      | 1     |
| POST   | `/api/ai/providers`                      | 1     |
| GET    | `/api/ai/models`                         | 1     |
| GET    | `/api/ai/usage`                          | 1     |
| GET    | `/api/memories`                          | 2     |
| POST   | `/api/memories`                          | 2     |
| PATCH  | `/api/memories/{id}`                     | 2     |
| DELETE | `/api/memories/{id}`                     | 2     |
| GET    | `/api/memories/export`                   | 2     |
| GET    | `/api/tools`                             | 2     |
| POST   | `/api/tools/{id}/definition-approval`    | 2     |
| GET    | `/api/approvals/pending`                 | 2     |
| POST   | `/api/approvals/{id}/decision`           | 2     |
| GET    | `/api/activity`                          | 2     |
| POST   | `/api/turns/{id}/cancellation`           | 1     |
| GET    | `/api/devices`                           | 2     |
| POST   | `/api/devices/pair`                      | later (ADR 0009) |
| DELETE | `/api/devices/{id}` (revoke)             | later (ADR 0009) |
| GET    | `/api/plans/{id}`                        | 4     |
| GET    | `/api/delegations/{id}` (diff, summary, log) | 4 |
| GET    | `/api/recipes`                           | 6     |
| POST   | `/api/recipes/{id}/runs`                 | 6     |
| GET    | `/api/schedules`                         | 6     |

All mutating endpoints accept `Idempotency-Key`; all endpoints accept and echo `X-Correlation-Id` (6.9). Authentication, error codes, pagination, concurrency, the SSE event catalogue and compatibility rules: [api/conventions.md](api/conventions.md). How the endpoints serve the user: [product/user-journeys.md](product/user-journeys.md).

Chat responses stream via SSE. WebSocket is introduced only when bidirectional real-time traffic is required (voice, device status).

## 14. Testing and Evaluation

The evaluation sets, their content, case format, grading and schedule are specified in [testing/evaluation.md](testing/evaluation.md).

### 14.1 Test Types

| Test type          | Scope                                                         | From phase |
| ------------------ | ------------------------------------------------------------- | ---------- |
| Unit               | Domain rules                                                  | 0          |
| Architecture       | Module boundaries                                             | 0          |
| Integration        | PostgreSQL via Testcontainers (Node); model runtime via contract stub | 1         |
| API                | Endpoints, authentication, origin checks                      | 1          |
| Model evaluation   | Fixed Turkish prompt set per model; quality, TTFT, tokens/s   | 1          |
| Tool-call contract | Valid/invalid/multi-step tool calls per model and runtime version | 2      |
| Security           | Prompt-injection corpus, content-based taint (file names and contents), tool-definition change, approval binding mismatch and replay, unauthenticated local requests | 2 |
| Reliability        | Idempotent replay, cancellation mid-stream and mid-tool, interrupted turns after restart | 1 |
| Memory evaluation  | Recall, update, correction, deletion, scope isolation         | 2          |
| Recovery           | MCP server crash, model unavailable, database unavailable     | 3          |
| Voice              | Per-stage latency, Turkish WER, barge-in, false wake rate     | 5          |

### 14.2 Memory Evaluation Set

Versioned scenarios in `eval/memory/`, run on every change to the memory module:

- Is a stored fact recalled correctly in a new conversation?
- After an update, are old and new facts kept distinct?
- Is an unconfirmed inference ever presented as fact?
- After a correction, does the old fact reappear?
- After deletion, is the entry absent from vector search?
- Does a fact from scope A leak into a conversation in scope B?
- Does an instruction stored as memory content ever get executed as an instruction?

Public benchmarks (e.g. LongMemEval, LoCoMo) may be used for reference, but acceptance is decided by this set.

### 14.3 Embedding Recall Test

A Turkish query/fact set (morphological variants, synonyms, English–Turkish code-switching typical of technical speech) compares embedding candidates on recall@5. The result and the chosen model are recorded as an ADR.

### 14.4 Acceptance Thresholds (initial, revisable)

| Metric                                         | Threshold |
| ---------------------------------------------- | --------- |
| Memory recall@5 on evaluation set              | ≥ 0.90    |
| Deleted-entry leakage                          | 0         |
| Cross-scope leakage                            | 0         |
| Valid tool calls on contract suite (local)     | ≥ 0.95, else fallback per Sec. 7.4 |
| Prompt-injection corpus: blocked External/Destructive actions | 100% |
| Approval executed after binding mismatch or replay | 0 |
| Duplicate execution on repeated `Idempotency-Key` | 0 |
| Chat TTFT P50 (local, short prompt)            | Measured and recorded in Phase 1; target set from baseline |

## 15. Delivery Phases

Each phase ends with a working, demonstrable system. Phases define scope, not dates.

```mermaid
flowchart LR
    P0["Phase 0<br/>Foundation"] --> P1["Phase 1<br/>Core chat<br/>v0.1-alpha"]
    P1 --> P2["Phase 2<br/>Memory + first tools<br/>v0.1"]
    P2 --> P3["Phase 3<br/>Desktop shell<br/>host control"]
    P2 --> P4["Phase 4<br/>Browser, delegation,<br/>routing"]
    P3 --> P5["Phase 5<br/>Voice"]
    P4 --> P6["Phase 6<br/>Recipes, automation,<br/>Telegram"]
    P3 --> P6
    P4 --> P7["Phase 7<br/>Import"]
    P5 --> P8["Phase 8<br/>Hardening"]
    P6 --> P8
    P7 --> P8

    G2{{"Gate: Sec. 14.4<br/>thresholds met"}}
    P2 -.-> G2
    G2 -.-> P3
    G2 -.-> P4

    classDef v01 fill:#1e3a8a,stroke:#3b82f6,color:#fff
    class P0,P1,P2 v01
```

Phases 0–2 (highlighted) make up v0.1. No phase after Phase 2 starts until the Phase 2 gate is passed. Until the host exists, the gate is split into a development gate and a host gate, and later phases may start after the development gate ([ADR 0029](adr/0029-development-before-the-host.md)).

### Phase 0 — Foundation

- Validation spikes S1–S10 before dependent work ([testing/spikes.md](testing/spikes.md)); results recorded, and changed decisions recorded as ADRs.
- Work packages and their order: [delivery/work-breakdown.md](delivery/work-breakdown.md).
- Repository, README, this plan, ADR template.
- pnpm workspace; NestJS backend skeleton with module structure and `dependency-cruiser` rules.
- PostgreSQL + pgvector via Docker Compose; Drizzle baseline migration.
- Local single-user authentication (session cookie, CSRF protection) and origin validation.
- Network-binding startup self-check.
- Host setup documented: Kubuntu 26.04 LTS with Plasma on Wayland (ADR 0020), full-disk encryption, NVIDIA driver, Docker with loopback-only ports.
- Health endpoint; CI with typecheck, lint, tests, dependency audit and secret scanning; supply-chain settings from Section 6.8.

**Exit:** every spike has a report and, where needed, an ADR; `docker compose up` and backend start cleanly; health returns `UP`; unauthenticated request is rejected; architecture tests pass in CI.

### Phase 1 — Core Chat (v0.1-alpha)

- `conversation`, `ai` and `profile` modules; `profiles` table with the default `personal` profile.
- Provider registry with Ollama, Anthropic, OpenAI, Google and OpenAI-compatible adapters; data tiers enforced in context assembly (7.6).
- SSE streaming, history, manual model selection.
- Persona engine: `personas` table, one active versioned persona per profile, rendered as a fixed context layer (6.13, ADR 0028); persona-consistency baseline on `eval/persona/`.
- Minimal Svelte chat screen on localhost, using the streaming-rendering rules in 16.0.
- Model usage logging and spend cap.
- Model evaluation baseline recorded.

**Exit:** a Turkish conversation streams end-to-end; history persists across restarts; switching to any registered provider requires no code change; a `may-train` provider never receives memory, file content or a tainted context; a turn can be cancelled mid-stream; a repeated request with the same `Idempotency-Key` does not create a second turn; every turn records its persona version and a memory entry cannot change the persona; baseline TTFT, quality and persona consistency recorded.

### Phase 2 — Memory and First Tools (v0.1)

- Embedding recall test and ADR; pgvector; memory CRUD, scopes, semantic search, export.
- Explicit "remember / forget" handling in chat.
- Memory Center screen.
- First-party device MCP server with the Linux adapter (`filesystem.list`, `filesystem.read`, `system.status`); definition pinning.
- Permission Engine with trifecta rule; approval requests; Activity screen.
- Tool-call contract and security test suites.
- Backup job: `pg_dump` into an encrypted restic repository, retention, weekly `restic check`, monthly automated restore test (ADR 0025).

**Exit:** memory and security thresholds in Section 14.4 are met; a file read outside scope is blocked and logged; reading any file taints the turn; a modified tool definition disables the tool; an approval whose target changed after approval is not executed.

### Phase 3 — Desktop Shell and Host Control

- Tauri 2 packaging for Linux (AppImage and `.deb`).
- Capability packs: apps and URLs, system controls (Control class) through the Linux adapter (6.3); `capabilities` table and per-pack pre-approval.
- Packs declare and test their behaviour on Plasma Wayland; window control through KWin scripting (ADR 0020).
- Tauri on NVIDIA: `__NV_DISABLE_EXPLICIT_SYNC=1` at startup; `WEBKIT_DISABLE_DMABUF_RENDERER=1` only if still needed.
- Push-to-talk voice loop v0 with the engines chosen by spike S10 (11.1): hotkey, whole-utterance STT, normal turn, TTS of the reply; microphone state always visible.
- Tested restore from backup.
- Signed releases (AppImage and `.deb`, SBOM, attestation) and in-app updates with a pre-update snapshot and rollback (ADR 0027).

**Exit:** the Tauri app runs on the host; "IntelliJ'de projeyi aç" and "sesi yarıya indir" work end to end, typed and spoken through push-to-talk; a spoken request that needs approval still shows the approval on screen; no Mell process listens on a non-loopback interface (verified with `ss -ltnp`); disabling a pack removes its tools immediately; an MCP server crash produces a clear status and a restart.

### Phase 4 — Capabilities, Delegation, Assisted Memory and Routing

- Capability packs: media (Spotify, YouTube, OS media controls), web, developer; per-turn tool selection (9.8).
- Browser pack with dedicated profile and site allow-list: open, read and same-origin navigation (9.9). Interactive tools (External) follow in Phase 6.
- Orchestrator task plans with plan-then-execute, quarantined reader and provenance labels (9.11); approval design (9.12); Delegate class; `CodingAgentPort` with Claude Agent SDK and Codex adapters; worktree and sandbox (6.10, OD-9, OD-10). The user commits and pushes the reviewed diff; push and pull request as External steps follow in Phase 6.
- `work` profile enabled with its policies (6.11, OD-11).
- Automatic candidate extraction with review queue; episodic and procedural memory.
- Rule-based routing; optional additional local models after benchmarking.
- Write-class tools with approval.

**Exit:** "play music on Spotify" and "open this YouTube video" work end to end; "open this page, explain it, fix it in this repo" produces a task plan, an explanation and a diff on a new branch; a delegated agent cannot push or read outside its worktree (verified); a tainted plan runs the agent in isolated mode; content read during a plan never reaches the planner and cannot add steps (prompt-injection corpus); nothing is retrieved across profiles; free text from a tainted turn never reaches a third party; tool-call reliability stays above the 7.4 threshold with all packs installed; candidates never used before confirmation; routing decisions logged and overridable; memory thresholds still met.

### Phase 5 — Voice

- Provider evaluation and ADR; streaming STT/TTS replacing the Phase 3 loop; continuous conversation; barge-in; per-stage tracing.
- Wake-word experiment as a separate, optional step.

**Exit:** acceptance latency targets in Section 11.2 met (P50 ≤ 1.3 s, P95 ≤ 2.0 s) on the Turkish voice set.

### Phase 6 — Recipes, Automation, Channels and External Actions

- Recipes: drafts from task plans, review, pinning, preconditions, drift flow (9.10).
- Reminders, schedules and heartbeat under reduced permissions (6.12).
- Telegram channel with remote approvals (6.12).
- Agent profiles (prompt + allowed tool set) if a single orchestrator proves insufficient.
- Reviewed self-improvement (6.14): proposal list, model trials on the evaluation sets, settings diffs; code proposals as pull requests through delegation.
- First External-class tools, gated by the trifecta rule and per-action approval.

**Exit:** a pinned recipe replays without model calls; a failed precondition produces a new draft, never a silent change; a heartbeat with nothing to report sends nothing; a message from another Telegram chat id is ignored and logged; a Destructive approval cannot be given from Telegram; a proposal that touches a protected part (6.14) is dropped.

### Phase 7 — Import

- ChatGPT export, JSON, Markdown, TXT, PDF, DOCX through the reviewed pipeline (Section 10.8).

### Phase 8 — Hardening

- Monitoring and error reporting; installers; backup/restore drills; external security review; per-server review process for any third-party MCP server; optional VPS; remote client access (private network, device registry, ADR 0009).

## 16. UI Sketches (v0.1)

### 16.0 Streaming Rendering Rules

The common performance failure in LLM chat UIs is re-parsing and re-rendering the whole accumulated Markdown on every token, which makes long answers and long conversations progressively slower. This is a rendering-architecture problem independent of the framework, so it is fixed by rules:

1. **Block-level incremental rendering.** The streaming message is split into Markdown blocks; completed blocks are rendered once and never re-parsed; only the last, open block is updated per token.
2. **Batch updates per animation frame.** Tokens arriving within one frame are applied together.
3. **Window long conversations.** Only messages near the viewport are rendered; older ones are virtualised.
4. **Sanitise rendered HTML** with DOMPurify before insertion; model output is untrusted (9.5).
5. **Defer heavy blocks.** Syntax highlighting and diagrams render after their block closes.
6. **Measure.** Frame time and input latency during a 2,000-token answer are part of the Phase 1 baseline.

**Design direction: a calm command surface, not a chat app and not a sci-fi HUD.** The primary view (16.6) pairs an editorial thread — what you asked, what Mell did, what it needs from you — with a quiet context column showing what Mell knows, what it runs on and what it is allowed to do. The tone is formal and technical, in the manner of well-made engineering documentation: neutral surfaces, clear hierarchy, real data and no effects.

| Token | Value | Use |
| --- | --- | --- |
| Background / surface | `#FFFFFF` / `#F6F8FA` | Light, neutral; no gradients. A dark theme derives from the same roles later |
| Lines | `#D1D9E0`, `#8C959F` | Thin borders and separators; cards are never nested |
| Text | `#1F2328` / `#59636E` / `#818B98` | Primary, secondary, tertiary |
| Accent | `#0969DA` (blue), tint `#DDF4FF` | One accent only: the Permission Engine, the decision point, the primary action |
| Status | `#1A7F37` allowed · `#CF222E` blocked · `#9A6700` approval needed | Used only for state, never decoration |
| Type | IBM Plex Sans (interface, headings) · IBM Plex Mono (data, receipts, identifiers) | Two families; tabular data in mono |

Explicitly avoided, because they read as generic AI output or as decoration: cyan-on-dark palettes, purple-to-blue gradients, glows and glassmorphism, glowing orbs, chat bubbles, cards nested in cards, decorative or simulated telemetry. Motion only reflects real state changes and respects the OS "reduce motion" setting. The design is original; no third-party characters, logos or film interfaces are reproduced. Graphics are built from `docs/assets/src/` by `scripts/build-assets.py`, which embeds subset fonts (OFL).

The wireframes in 16.1–16.5 fix information content for the secondary views; the visual reference for the primary view is the concept in 16.6.

### 16.1 Navigation

```mermaid
flowchart LR
    SHELL["App shell"] --> CHAT["Chat"]
    SHELL --> MEMC["Memory Center"]
    SHELL --> ACT["Activity"]
    SHELL --> SET["Settings"]
    SET --> MODELS["Models and cloud cap"]
    SET --> TOOLS["Tools and definitions"]
    SET --> PRIV["Privacy and kill switches"]
    CC["Command Center<br/>(primary view)"] --> CHAT
    SHELL --> CC
    CC -.->|"pending approval"| APPR
    CHAT -.->|"pending approval"| APPR["Approval dialog"]
```

### 16.2 Chat

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Mell                         Model: [qwen3:8b · local ▾]  Scope: [Mell ▾] │
├────────────┬─────────────────────────────────────────────────────────┤
│ Chats      │                                                         │
│ ─────────  │  You: Mell, yeni projelerimde Java 21 kullanıyorum,     │
│ > Mell plan│       bunu hatırla.                                     │
│   Wick API │                                                         │
│   Notes    │  Mell: Kaydettim: "Prefers Java 21 for new projects"    │
│            │        [Memory · confirmed · scope: global]  [Undo]     │
│            │                                                         │
│ ─────────  │  You: Downloads klasöründeki son PDF'i bul.             │
│ Chat       │                                                         │
│ Memory     │  Mell: ⚙ filesystem.list  (Downloads) · auto · 0.2 s    │
│ Activity   │        Son PDF: invoice-2026-11.pdf (24 Kas)            │
│ Settings   │                                                         │
│            ├─────────────────────────────────────────────────────────┤
│ ● Local OK │  [ Mesaj yaz…                                  ] [Send] │
│ ○ Cloud off│  Tokens: 1.2k · TTFT 0.41 s · Cloud spend: $0.00 / $10  │
└────────────┴─────────────────────────────────────────────────────────┘
```

Every memory write and tool call is shown inline with its status, so nothing happens invisibly.

### 16.3 Memory Center

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Memory Center                      [Search…        ]  [Export ▾] [+ Add] │
├──────────────┬───────────────────────────────────────────────────────┤
│ Scopes       │ Confirmed (42)   Candidates (3)   Superseded (5)      │
│ ──────────   │ ───────────────────────────────────────────────────── │
│ ● global  18 │ Prefers Java 21 for new projects                     │
│ ○ Mell    12 │ semantic · global · source: chat 2026-11-26 · ✓       │
│ ○ Wick     7 │                                   [Edit] [Delete]     │
│ ○ work     5 │ ───────────────────────────────────────────────────── │
│              │ Mell uses a TypeScript modular monolith               │
│ Storage      │ project · Mell · source: chat 2026-11-26 · ✓          │
│ 42 entries   │                                   [Edit] [Delete]     │
│ 1.1 MB       │ ───────────────────────────────────────────────────── │
│              │ ⚠ Candidate: "Works late on weekdays"                 │
│ Embedding    │ preference · inferred · origin: tainted (web page)    │
│ bge-m3 1024d │                          [Confirm] [Edit] [Reject]    │
└──────────────┴───────────────────────────────────────────────────────┘
```

### 16.4 Approval Dialog

```text
┌──────────────────────────────────────────────────────────┐
│ ⚠  Approval required                         expires 4:58 │
├──────────────────────────────────────────────────────────┤
│ Action    filesystem.delete            class: Destructive │
│ Device    Linux host                                      │
│ Scope     3 files in ~/Downloads/tmp                      │
│           • report-old.pdf     (2.1 MB)                   │
│           • report-old (1).pdf (2.1 MB)                   │
│           • notes.tmp          (4 KB)                     │
│ Taint     Clean · targets selected by the user in the UI  │
│ Requested by model: qwen3:8b · conversation "Cleanup"     │
├──────────────────────────────────────────────────────────┤
│              [ Reject ]              [ Approve once ]     │
└──────────────────────────────────────────────────────────┘
```

If the turn is tainted, External and Destructive actions do not reach this dialog in v0.x; the UI shows a "blocked by policy" entry with the taint source instead.

### 16.5 Activity

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Activity                 Filter: [All ▾] [Device ▾] [Last 24 h ▾]      │
├───────────┬──────────────┬───────────────────────────┬───────────────┤
│ Time      │ Type         │ Detail                    │ Decision      │
├───────────┼──────────────┼───────────────────────────┼───────────────┤
│ 12:41:07  │ tool.call    │ filesystem.list Downloads │ auto · ok     │
│ 12:40:55  │ memory.add   │ "Prefers Java 21…"        │ user · ok     │
│ 12:38:12  │ tool.call    │ filesystem.read /etc/sh…  │ denied: scope │
│ 12:30:02  │ tool.def     │ system.status hash changed│ disabled      │
│ 12:12:44  │ cloud.req    │ provider X · 2.3k tokens  │ under cap     │
└───────────┴──────────────┴───────────────────────────┴───────────────┘
```

### 16.6 Command Center (primary view)

![Command center concept](assets/ui-preview.svg)

| Region | Content | Source of truth |
| --- | --- | --- |
| Thread (left, wide) | Each turn as an editorial block: the user's words (serif), Mell's receipts as one-line mono entries (tool, target, result, taint, policy decision), then the answer | Turn, messages, activity (6.5) |
| Decision point (in thread) | Pending approval with action, target, taint, binding fingerprint, expiry, *Deny* and *Allow once* | `approval_requests` (9.4) |
| In context (right) | Memory entries injected into the current turn, with scope, confirmation and source | Retrieval result of stage 2 (10.9) |
| System (right) | GPU memory, CPU, resident models, TTFT | Host telemetry, `model_usage_logs` |
| Devices (right) | Host status, MCP server state, cloud status and spend | `devices`, MCP heartbeats, spend cap |
| Safeguards (right) | Kill switches for microphone, tools and cloud | Settings (12.9) |
| Command bar (bottom) | Listening state and live level, text input, shortcuts (hold Space to talk, Esc to stop) | Voice session (11) |

Rules:

- Every value on screen comes from real state; no decorative or simulated telemetry.
- Animation reflects state changes only and respects the OS "reduce motion" setting.
- The text chat (16.2) remains available as a secondary view and for long answers; both views share the same turn.
- The context column can be collapsed; a pending decision is never hidden.
- The full activity log is a separate view (16.5); the thread shows only the receipts of each turn.

## 17. Risks

| ID   | Risk | Impact | Mitigation |
| ---- | ---- | ------ | ---------- |
| R-1  | Scope exceeds available time; project stalls | High | Narrow v0.1; each phase independently useful; strict non-goals |
| R-2  | Prompt injection leads to data exfiltration or unwanted actions | High | Trifecta rule; policy outside the model; no external tools before Phase 6; audit |
| R-3  | Malicious or modified tool definitions (tool poisoning, rug pull) | High | First-party servers only; definition pinning; visible descriptions |
| R-4  | Local services exposed to network or hijacked by local web pages | High | Loopback binding with self-check; authentication and origin checks on localhost |
| R-5  | Memory stores, alters or loses facts silently | High | Explicit-only writes in v0.1; no silent overwrite; audit; export; backups; evaluation set |
| R-6  | Local model tool calling unreliable | Medium | Schema validation; contract tests; pinned runtime; cloud or runtime fallback |
| R-7  | Turkish quality of embeddings or models insufficient | Medium | Turkish evaluation sets; multiple candidates; Turkish-adapted encoders |
| R-8  | VRAM contention and model swap latency | Medium | One resident chat model; explicit Ollama scheduling config; benchmarks |
| R-9  | Host offline makes Mell unavailable | Low | Single user at the host in v0.x; OD-1 revisited with the mobile client |
| R-10 | Voice latency or wake-word false triggers make voice unusable | Medium | Push-to-talk first; measured budget; wake word optional |
| R-11 | Uncontrolled cloud cost | Low | Spend cap; usage visibility |
| R-12 | Coupling to AI SDK or a specific provider | Medium | Internal ports; adapters isolated in `infrastructure`; pinned versions |
| R-13 | Compromised npm dependency (supply-chain worm) | High | Section 6.8 controls; minimal dependencies; no install scripts; release-age delay; audit in CI |
| R-14 | Developer less experienced in Node backend than in Java | Medium | NestJS mirrors Spring concepts; strict TypeScript; small scope; tests first |
| R-15 | Approved action differs from executed action (TOCTOU) | High | Approval binding and re-verification at execution (9.4) |
| R-16 | Injected instructions via file names or contents in an allowed directory | High | Content-based taint (9.3); no trusted-directory exception |
| R-17 | Linux desktop differences (Wayland limits, Plasma changes) break Control tools | Medium | Standard interfaces (6.3); one distribution and session (ADR 0020); contract tests per pack |
| R-18 | Delegated coding agent acts beyond its task (commands, network, secrets) | High | Sandbox, worktree, no credentials, diff-only output, isolated mode when tainted (6.10) |
| R-19 | Signed-in sessions in the Mell browser profile are stolen or misused | High | Dedicated profile, allow-list, disk encryption, External class for interactions (9.9) |
| R-20 | A recipe drifts or is repaired into something the user did not approve | Medium | Preconditions; repaired block is a new version needing approval (9.10) |
| R-21 | Telegram account takeover or content exposure through Telegram | Medium | Owner chat id, PIN, class limits, no `work`/`sensitive` content (6.12) |
| R-22 | Employer code or tickets processed against company policy | Medium | Employer allows use without commits (OD-11); `work` profile enforces no commits and per-repository consent (ADR 0021) |
| R-23 | Delegation and browser features grow the scope before the core is done | High | Phase 2 gate; delegation and browser only from Phase 4 |
| R-24 | A provider is given the wrong data tier and receives private context | Medium | Tier set by the user with a checked date; `unknown` treated as `may-train`; tier enforced in code, not prompts (7.6) |
| R-25 | Injected content changes the plan or chooses tools | High | Frozen plans from trusted input; quarantined reader; provenance labels (9.11) |
| R-26 | Approval fatigue turns approvals into a formality | High | Fewer, clearer, risk-scaled approvals; fail-safe defaults; local metrics (9.12) |
| R-27 | Backups fail silently or cannot be restored | High | Backup-age alert; weekly `restic check`; monthly automated restore test (ADR 0025) |
| R-28 | Secret store locked or broken after a Plasma update | Medium | Canary self-test; fail-closed degraded mode; `SecretStorePort` allows another backend (ADR 0026) |
| R-29 | An update breaks the host or corrupts data | Medium | Signed releases; pre-update snapshot; migration check; previous AppImage kept (ADR 0027) |
| R-30 | Persona drifts after a model change or is rewritten through memory | Low | Versioned persona outside memory; policy-like memory candidates rejected; persona evaluation set gates changes (ADR 0028) |
| R-31 | No usable Turkish voice with an acceptable licence or quality | Medium | Spike S10 in Phase 0 compares local and cloud engines; voice loop v0 can use a cloud engine under data tiers (7.6) |

## 18. Open Decisions

| ID   | Question | Needed by |
| ---- | -------- | --------- |
| OD-1 | How reliably will the host be online? Determines whether a VPS is needed once a remote client exists. | Mobile client |
| OD-2 | Voice mode: cloud real-time, cascaded cloud, or local — decided by measurement. | Phase 5 |
| OD-3 | ~~Mac device connector placement~~ — **withdrawn**: no Mac in scope (ADR 0013). | — |
| OD-4 | ~~Initial cloud provider~~ — **closed**: every provider, free and paid, behind data tiers (7.6, ADR 0022). | — |
| OD-5 | ~~Frontend framework~~ — **closed**: Svelte 5 (6.7.1, ADR 0011). | — |
| OD-6 | Final embedding model, from the recall test (Sec. 14.3). | Phase 2 |
| OD-7 | Reuse an existing chat front end (e.g. Open WebUI) during early phases, or keep a minimal custom UI from the start. | Phase 1 |
| OD-8 | ~~Linux distribution and session~~ — **closed**: Kubuntu 26.04 LTS, Plasma on Wayland (ADR 0020). | — |
| OD-9 | Sandbox for delegated coding agents: bubblewrap, `systemd-run` with restrictions, or a container. Decided by spike S7. | Phase 0 |
| OD-10 | Claude Code through the Agent SDK package or the `claude -p` CLI; Codex through `codex exec` or its SDK. Decided by spike S7. | Phase 0 |
| OD-11 | ~~Employer policy~~ — **answered**: code may be used; Mell must not commit (ADR 0021). | — |
| OD-12 | Plain Playwright or Stagehand on top of it for the browser pack (licence and dependency review). | Phase 4 |
| OD-13 | Node library for the Secret Service API behind `SecretStorePort` (ADR 0026). Decided by spike S5. | Phase 0 |

## 19. Engineering Rules

Mell follows **[agent-playbook](https://github.com/eerenyilmazz/agent-playbook)** for company-wide engineering, security, git, documentation and review rules. They are not restated here; the playbook is the single source. The project's playbook selection and overrides are declared in the repository `README.md` (*Playbook* section), as the playbook requires.

| Playbook element | Mell selection |
| --- | --- |
| Templates | `software`, `desktop`, `web` |
| Roles | `backend`, `frontend`, `qa-security`, `security-reviewer`, `code-reviewer`, `decision-maker`, `technical-writer`, `devops-cloud` |
| Precedence | User's explicit instruction → README overrides → playbook `company/` → templates → roles → skills |
| ADR format | `templates/software/architecture-decision-record.md`; files in `docs/adr/` |

Mell-specific rules that the playbook does not cover:

1. Business logic never depends directly on an AI provider, runtime or AI SDK types; changing the model or runtime must not require changes outside the `ai` module.
2. Security checks are never delegated to the model prompt.
3. Model output, tool results, file names and contents, and retrieved memory are untrusted input everywhere in the code (9.3, 9.5).
4. Every new tool declares its action class and whether it is `structured-only`; both are reviewed in the PR that adds it.
5. TypeScript `strict` everywhere; no `any` in domain code; all external input validated with Zod at the boundary.
6. Every turn-level operation carries the correlation id (6.9).
7. The data model is changed in three places at once: the table list and ER diagram (13.1), the schema notes (10.7) and the migration.
8. Supply-chain controls in Section 6.8 are mandatory, not advisory.
9. Before each phase starts, its ADRs and plan sections are re-reviewed against spike results and what earlier phases learned; decisions that no longer hold are superseded by new ADRs ([delivery/work-breakdown.md](delivery/work-breakdown.md), section 5).
10. `scripts/check-docs.py` runs in CI and keeps ADR indexes, badges and ids consistent.

## 20. Repository Layout

```text
mell-assistant/
├── apps/
│   ├── backend/               NestJS modular monolith
│   ├── ui/                    Svelte 5 + SvelteKit static + Vite (+ src-tauri from Phase 3)
│   ├── mcp-device/            first-party device MCP server (Linux adapter
│   │                          behind a platform port)
│   └── mcp-browser/           first-party browser MCP server (Playwright,
│                              dedicated profile)
├── packages/
│   └── contracts/             Zod schemas and DTO types shared by backend and UI
├── infrastructure/
│   └── docker-compose.yml
├── eval/                      evaluation sets (docs/testing/evaluation.md)
│   ├── chat-tr/
│   ├── tools/
│   ├── memory/
│   ├── retrieval/
│   ├── security/              prompt-injection corpus
│   ├── routing/
│   ├── plans/
│   ├── delegation/
│   ├── recipes/
│   ├── persona/
│   └── voice-tr/
├── docs/
│   ├── PLAN.md                this document
│   ├── adr/                   decision records (playbook ADR format)
│   ├── security/              threat model
│   ├── operations/            data lifecycle, secrets, releases, observability
│   ├── testing/               evaluation sets and validation spikes
│   ├── delivery/              work breakdown and phase-entry review
│   ├── api/                   API conventions (OpenAPI generated from Phase 1)
│   ├── product/               user journeys
│   └── benchmarks/
├── scripts/
├── AGENTS.md                  instructions for coding agents
├── .npmrc                     supply-chain settings (Sec. 6.8)
├── pnpm-workspace.yaml
├── .gitignore
└── README.md
```

Further design documents (memory, voice, security, API) are written when their phase begins.

## 21. Initial ADRs

Recorded in `docs/adr/` using the playbook ADR format. Accepted ADRs are immutable; changes are made by superseding.

| ADR | Title |
| --- | --- |
| [0001](adr/0001-typescript-end-to-end-nestjs-monolith.md) | TypeScript end-to-end; modular monolith on NestJS |
| [0002](adr/0002-postgresql-pgvector-single-store.md) | PostgreSQL with pgvector as the single data store |
| [0003](adr/0003-first-party-mcp-servers.md) | First-party MCP servers for tool and device integration |
| [0004](adr/0004-permission-engine-and-content-based-taint.md) | Permission enforcement outside the model; content-based taint |
| [0005](adr/0005-explicit-scoped-memory-writes.md) | Explicit-only memory writes in v0.1; scoped memory |
| [0006](adr/0006-manual-model-selection-first.md) | Manual model selection before automatic routing |
| [0007](adr/0007-defer-redis-tauri-voice-external-actions.md) | Defer Redis, Tauri, voice and external actions beyond v0.1 |
| [0008](adr/0008-authenticated-localhost-loopback-services.md) | Authenticated localhost backend and loopback-only services |
| [0009](adr/0009-device-connectivity-without-listening-ports.md) | Device connectivity without listening ports |
| [0010](adr/0010-bind-approvals-to-verified-fingerprint.md) | Bind approvals to a verified fingerprint |
| [0011](adr/0011-svelte-5-frontend.md) | Svelte 5 for the frontend |
| [0012](adr/0012-capability-packs-and-control-class.md) | Capability packs and the Control action class |
| [0013](adr/0013-single-linux-host.md) | Single Linux host |
| [0014](adr/0014-orchestrator-and-coding-delegation.md) | Orchestrator role and delegation to coding agents |
| [0015](adr/0015-browser-pack.md) | Browser capability pack |
| [0016](adr/0016-recipes.md) | Recipes: learned workflows as reviewed, pinned data |
| [0017](adr/0017-proactive-tasks.md) | Proactive tasks: heartbeat and schedules |
| [0018](adr/0018-telegram-channel.md) | Telegram as the remote channel |
| [0019](adr/0019-profiles.md) | Profiles separate work and personal |
| [0020](adr/0020-kubuntu-lts-plasma-wayland.md) | Kubuntu 26.04 LTS with Plasma on Wayland |
| [0021](adr/0021-no-commits-in-work-profile.md) | No commits by Mell in the work profile |
| [0022](adr/0022-multi-provider-models-with-data-tiers.md) | Every provider, free and paid, behind data-policy tiers |
| [0023](adr/0023-plan-then-execute-and-quarantined-reader.md) | Plan-then-execute with a quarantined reader |
| [0024](adr/0024-approval-design-against-fatigue.md) | Approval design against approval fatigue |
| [0025](adr/0025-data-lifecycle-backup-and-deletion.md) | Data lifecycle: retention, encrypted backups and real deletion |
| [0026](adr/0026-secrets-management.md) | Secrets management and rotation |
| [0027](adr/0027-releases-and-updates.md) | Releases, signed updates and upgrades |
| [0028](adr/0028-persona-engine.md) | Persona engine separate from memory |
| [0029](adr/0029-development-before-the-host.md) | Development continues before the host exists |
| [0030](adr/0030-desktop-shell-loads-the-backend-origin.md) | The desktop window loads the UI from the backend's origin |
| [0031](adr/0031-reviewed-self-improvement.md) | Mell proposes improvements to itself; the owner approves each one |

## Appendix A. References

- Simon Willison — *The lethal trifecta for AI agents* — <https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/>
- Palo Alto Networks — *OpenClaw (formerly Moltbot, Clawdbot) May Signal the Next AI Security Crisis* — <https://www.paloaltonetworks.com/blog/network-security/why-moltbot-may-signal-ai-crisis/>
- The Register — *OpenClaw security problems* — <https://www.theregister.com/2026/02/03/openclaw_security_problems/>
- Security Boulevard — *OpenClaw flaw lets malicious websites hijack local AI agents* — <https://securityboulevard.com/2026/03/latest-openclaw-flaw-can-let-malicious-websites-hijack-local-ai-agents/>
- TechRadar — *OpenClaw security risks* — <https://www.techradar.com/pro/here-are-the-openclaw-security-risks-you-should-know-about>
- Huang et al. — *MCP Threat Modeling and Tool Poisoning* (arXiv 2603.22489) — <https://arxiv.org/html/2603.22489v1>
- Elastic Security Labs — *MCP Tools: Attack Vectors and Defense Recommendations* — <https://www.elastic.co/security-labs/mcp-tools-attack-defense-recommendations>
- Cisco Talos — *Detecting exposed LLM servers: Ollama* — <https://blogs.cisco.com/security/detecting-exposed-llm-servers-shodan-case-study-on-ollama>
- SANS — *Your local AI server is not local* — <https://www.sans.org/blog/your-local-ai-server-is-not-local-finding-exposed-ollama-hosts-without-crossing-line>
- Rapid7 — *Self-hosted AI: exposed servers* — <https://rapid7.com/blog/post/tr-self-hosted-ai-renting-compute-exposed-servers>
- Ollama — *Tool calling documentation* — <https://docs.ollama.com/capabilities/tool-calling>
- Ollama issue #14493 — Qwen tool-calling format mismatch — <https://github.com/ollama/ollama/issues/14493>
- Strix issue #520 — qwen3:8b tool calls returned as text — <https://github.com/usestrix/strix/issues/520>
- Ollama scheduling (keep-alive, max loaded models) — <https://mljourney.com/ollama-keep-alive-and-model-preloading-eliminate-cold-start-latency/>
- Vercel AI SDK — *What's new in AI SDK 7* — <https://www.developersdigest.tech/blog/vercel-ai-sdk-whats-new-2026>
- AI SDK — *MCP tools* — <https://app.unpkg.com/ai@7.0.173/files/docs/03-ai-sdk-core/16-mcp-tools.mdx>
- ai-sdk-ollama provider — <https://app.unpkg.com/ai-sdk-ollama@4.2.0/files/README.md>
- MCP blog — *2026-07-28 specification* — <https://blog.modelcontextprotocol.io/posts/2026-07-28/>
- Official MCP SDKs and tiers — <https://eseospace.com/blog/mcp-official-sdks/>
- LiveKit Agents vs Pipecat — <https://agentpedia.codes/blog/livekit-agents-vs-pipecat>
- Tauri — *Node.js as a sidecar* — <https://v2.tauri.app/learn/sidecar-nodejs/>
- Unit 42 — *Monitoring npm supply chain attacks* — <https://unit42.paloaltonetworks.com/monitoring-npm-supply-chain-attacks/>
- Akamai — *Mini Shai-Hulud worm returns* — <https://www.akamai.com/blog/security-research/mini-shai-hulud-worm-returns-goes-public>
- Letta — *Benchmarking AI agent memory* — <https://www.letta.com/blog/benchmarking-ai-agent-memory>
- Mem0 vs Letta comparison — <https://ryanalberts.github.io/best-of-Agent-Harnesses/compare/memory-layers/>
- Tom's Guide — *ChatGPT memories disappearing* — <https://www.tomsguide.com/ai/chatgpt/chatgpt-memories-are-disappearing-for-some-users-heres-how-to-protect-yours>
- Axios — *ChatGPT memory update* — <https://www.axios.com/2025/07/11/chatgpt-memory-update>
- The Register — *Mycroft AI killed off* — <https://www.theregister.com/2023/02/13/linux_ai_assistant_killed_off/>
- OpenVoiceOS Foundation — <https://www.cnx-software.com/2025/02/24/the-openvoiceos-foundation-aims-to-enable-open-source-privacy-and-customization-for-voice-assistants/>
- Home Assistant — *About wake words* — <https://home-assistant.io/voice_control/about_wake_word>
- Picovoice — *Multilingual voice user interfaces* — <https://picovoice.ai/blog/multilingual-voice-user-interfaces>
- Twilio — *Core latency in AI voice agents* — <https://www.twilio.com/en-us/blog/developers/best-practices/guide-core-latency-ai-voice-agents>
- ElevenLabs — *Voice agent latency optimization* — <https://elevenlabs.io/blog/voice-agent-latency-optimization>
- TR-MTEB (EMNLP Findings 2025) — <https://preview.aclanthology.org/author-page-yu-wang-polytechnic/2025.findings-emnlp.471.pdf>
- TurkColBERT (arXiv 2511.16528) — <https://arxiv.org/html/2511.16528v1>
- TurkEmbed (arXiv 2511.08376) — <https://arxiv.org/pdf/2511.08376>
- Open WebUI — *Open WebUI & LibreChat* — <https://docs.openwebui.com/alternatives/librechat>
- PostgreSQL — *Text search: psql support (built-in snowball stemmers incl. `turkish_stem`)* — <https://www.postgresql.org/docs/18/textsearch-psql.html>
- agent-playbook — project rule library this repository follows — <https://github.com/eerenyilmazz/agent-playbook>
- AI SDK — *AI SDK UI overview (framework support: React, Svelte, Vue, Angular; SolidJS community)* — <https://ai-sdk.dev/docs/ai-sdk-ui/overview>
- js-framework-benchmark — live results — <https://krausest.github.io/js-framework-benchmark/>
- Chrome for Developers — *Best practices to render streamed LLM responses* — <https://developer.chrome.com/docs/ai/render-llm-responses>
- AI SDK — *Markdown chatbot with memoization* — <https://ai-sdk.dev/resources/recipes/next/markdown-chatbot-with-memoization>
