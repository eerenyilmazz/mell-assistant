# Glossary

Terms as used in Mell's documentation. Plan sections are in parentheses.

| Term | Meaning |
| --- | --- |
| **Action class** | Category of a tool call that decides its default policy: read, launch, control, write, delegate, destructive, external, financial (9.2). |
| **Approval binding** | The fingerprint an approval is tied to — tool definition hash, canonical arguments hash, resolved scope, device, single-use id, expiry — re-verified immediately before execution (9.4). |
| **Candidate (memory)** | A proposed memory entry that is not yet confirmed and is never used as a fact (10.3). |
| **Capability pack** | A first-party MCP server that adds abilities (media, apps, web …) and declares each tool's action class, taint behaviour, credentials and devices (9.8). |
| **Confirmed (memory)** | A memory entry the user created or explicitly confirmed; the only kind injected as fact (10.3). |
| **Control (action class)** | Structured state changes in the user's own apps and accounts — play, pause, volume — automatic once a pack is pre-approved (9.2, 9.8). |
| **Correlation id** | Identifier assigned to a turn and propagated to every model call, tool call, approval, log line and span it causes (6.9). |
| **Data tier** | What a model provider may receive, from its terms: `local`, `no-train`, `may-train` or `unknown`; enforced when the context is built (7.6). |
| **Delegate (action class)** | Handing a task to an external coding agent (Claude Code, Codex) that can read, write and run commands; explicit approval every time, isolated mode in tainted turns (6.10). |
| **Device connector** | Process on a non-host device that opens an outbound, authenticated connection to the backend and carries MCP messages for that device's MCP server (6.3). Not used in v0.x: the host is the only device (ADR 0013). |
| **Heartbeat** | Periodic background check against a user-edited checklist that reports only when something needs attention (6.12). |
| **Hybrid retrieval** | Memory search that combines vector similarity and full-text search, fused by reciprocal rank fusion, after metadata filtering (10.9). |
| **Isolated mode** | How a delegated agent runs in a tainted turn: no web or network tools besides its model API, task text exactly as approved (6.10). |
| **Lethal trifecta** | The combination of access to private data, exposure to untrusted content and the ability to communicate externally, which enables data exfiltration through prompt injection (3.1). |
| **MCP** | Model Context Protocol; the standard protocol Mell uses between the backend and device tool servers (6.3). |
| **Persona** | Mell's versioned character per profile: name, tone, register, boundaries and voice settings. Changed only in settings, never by memory (6.13, ADR 0028). |
| **Permission Engine** | Deterministic code that decides whether a proposed tool call is allowed, denied or needs approval; the model never decides (9.1). |
| **Pinned tool definition** | A tool's name, description and schema approved by the user and stored with a hash; a changed hash disables the tool (9.6). |
| **Plan-then-execute** | Pattern where the plan is built only from trusted input and frozen before execution, so content read later cannot change it (9.11). |
| **Profile** | Top-level isolation such as `personal` or `work`, owning conversations, memory scopes, packs, sites, repositories and cloud, delegation and channel policies (6.11). |
| **Provenance label** | Per-value marker, `trusted` or `untrusted(source)`, that decides where a value may flow (9.11). |
| **Quarantined reader** | A model call with no tools, memory or history that reads untrusted content for one plan step and returns schema-checked, untrusted output (9.11). |
| **Recipe** | A reviewed, pinned, parameterised workflow stored as data and replayed deterministically, with AI blocks where judgement is needed (9.10). |
| **Resolved scope** | The concrete targets of an action as shown to the user, for example absolute paths with size and modification time (9.4). |
| **Rule of Two** | Meta's guideline that an agent session should have at most two of untrusted input, private data and state change or external communication, otherwise a human approves (9.11). |
| **Scope (memory)** | A user-defined memory space such as a project; retrieval uses the active scope plus `global` (10.2). |
| **Structured-only tool** | A tool whose outputs are all typed values produced by first-party code; its results do not taint a turn (9.3). |
| **Superseded (memory)** | A memory entry replaced by a newer one; kept for history and never injected as current (10.4). |
| **Taint** | Per-turn flag set when untrusted content enters the context; restricts what actions the turn may take (9.3). |
| **Task plan** | The ordered steps Mell shows before running a multi-step request; each step is checked by the Permission Engine (6.10). |
| **Tool poisoning** | Malicious instructions hidden in a tool's metadata, such as its description (3.1). |
| **TTFT** | Time to first token: delay between sending a request to a model and receiving its first output token (7.2). |
| **Turn pipeline** | The seven fixed stages every turn passes through: intake, context build, generate, policy, execute, respond, record (6.5). |
| **Turn** | One user input and everything Mell does in response; the unit of correlation, taint, cancellation and audit (6.5). |
