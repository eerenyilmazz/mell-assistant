# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Releases will use [Semantic Versioning](https://semver.org/) once code exists; until then, entries track versions of the project plan.

## [Unreleased]

### Changed

- Plan v0.10: reviewed self-improvement (6.14, ADR 0031). Mell proposes changes to its memory, recipes, models, settings and code; the owner approves each one, and protected parts are never proposed.
- Plan v0.9: persona engine separate from memory (6.13, ADR 0028): versioned persona per profile in a new `personas` table, rendered as a fixed context layer, recorded per turn, never changed by memory, gated by a new `eval/persona/` set. Voice brought forward: spike S10 on Turkish STT/TTS in Phase 0 and a push-to-talk voice loop v0 in Phase 3; Phase 5 keeps streaming voice, barge-in and the latency budget (11.1). Risks R-30 and R-31 added.
- README graphics redesigned in a formal technical style (light neutral surfaces, one blue accent, IBM Plex Sans and Mono) with English-only text; README examples in English. Plan v0.8.5: UI design tokens updated to match (16).
- Plan v0.8.4 (editorial): product name written as "Mell" in the plan, threat model, glossary, docs index, CONTRIBUTING and SECURITY; Windows path in the Activity sketch replaced; sketch alignment fixed. Accepted ADRs 0001–0005 and 0012 keep their original wording because accepted ADRs are immutable.
- Plan v0.8.3: validation spikes S1–S9 (`docs/testing/spikes.md`), Phase 0–2 work breakdown with phase-entry review (`docs/delivery/work-breakdown.md`), engineering rules 9–10, OD-9/OD-10/OD-13 moved to Phase 0 spikes; `scripts/check-docs.py` added to CI.
- Plan v0.8.2: API conventions (`docs/api/conventions.md`) and user journeys (`docs/product/user-journeys.md`); non-CRUD endpoints become sub-resources: `turns/{id}/cancellation`, `approvals/{id}/decision`, `tools/{id}/definition-approval`, `recipes/{id}/runs`.
- README rewritten: overview, capability map, architecture decisions, security layers, roadmap state, repository layout; stale items fixed (Telegram no longer out of scope, Mell naming, Kubuntu host).
- Plan v0.8.1: repository layout aligned with the evaluation sets and the operations and testing documents.
- Plan v0.8: host OS decided — Kubuntu 26.04 LTS with Plasma on Wayland (OD-8 closed, ADR 0020); employer allows code in Mell without commits (OD-11 answered, ADR 0021: agent commits discarded, diffs applied uncommitted in `work`). Every AI provider, free and paid, through a provider registry with data tiers (7.6, OD-4 closed, ADR 0022). Plan-then-execute with a quarantined reader and per-value provenance (9.11, ADR 0023) and approval design against fatigue (9.12, ADR 0024), from published defences (CaMeL, design-patterns paper, Agents Rule of Two). Operations specifications — data lifecycle with encrypted restic backups and real deletion (ADR 0025), secrets inventory and rotation (ADR 0026), signed releases and upgrades (ADR 0027), observability — and evaluation-set specification under `docs/operations/` and `docs/testing/`. Mell as orchestrator with task plans and delegation to Claude Code / Codex under a new Delegate action class (6.10, ADR 0014); browser pack (9.9, ADR 0015); recipes (9.10, ADR 0016); proactive tasks (ADR 0017); Telegram channel (ADR 0018); work/personal profiles with a `profiles` table from Phase 1 (6.11, ADR 0019); prior art, routing, modules, taint rules, security items 12–14, endpoints, phases 4 and 6, risks R-18–R-23 and OD-9–OD-12 updated; threat model and glossary extended.
- Plan v0.7: single Linux host (ADR 0013). Windows and macOS removed from scope; topology, device integration (Linux adapter: `xdg-open`, MPRIS, PipeWire, Secret Service), Phase 3 (desktop shell and host control), `devices.platform`, risks (R-9, new R-17) and open decisions (OD-1 moved, OD-3 withdrawn, new OD-8) updated; Docker ports must bind to `127.0.0.1` (Section 12); README, threat model and graphics follow.
- Plan v0.6: open-ended capabilities — capability packs, initial catalog (apps, system controls, media incl. Spotify and YouTube, web, developer, reminders, calendar, smart home), Control action class, free-text rules, per-turn tool selection, `capabilities` table; phases 3–4 re-scoped (ADR 0012).
- Plan v0.5.3: UI design direction — calm command surface with an editorial thread and context column, design tokens and anti-patterns (Section 16); new concept mockup.
- Visual identity for all README graphics: warm near-black, one signal-orange accent, Instrument Serif / Instrument Sans / Geist Mono embedded as subset fonts; sources in `docs/assets/src/`, built by `scripts/build-assets.py`.
- README redesigned: capability cards, UI concept mockup, architecture, turn pipeline, security model and roadmap graphics (SVG), technology badges and a collapsible request-flow diagram.
- Plan v0.5.2: frontend decided as Svelte 5 (ADR 0011, OD-5 closed); streaming-rendering rules for the chat UI (Section 16.0).

### Added

- File writes with approval (P4-08, PLAN 9.4): `filesystem.write` creates a text file or replaces its whole text inside the profile's allowed folders. New `files` pack, off by default. Every write asks, also when the pack is pre-approved; the dialog shows the path, the complete new text and the lines it removes. The approval is bound to the target as it is then (path, create or replace, content hash), the device checks it again as it writes, and a change in between asks again. Hidden files and folders, links, binary files and texts over 64 KiB are refused; folders are not created.

- Assisted memory (P4-10, PLAN 10.3): after a turn, a local model reads the user's own message and proposes up to three lasting facts as candidates. A fact is kept only when its quote stands in the message; instructions about Mell, passwords, keys and long numbers are dropped; private matters are stored as `sensitive`. Candidates wait in the Memory Center (counts on the chat page and the tab) and are never used before the user confirms them; at most 50 wait per profile. New memory types `episodic` and `procedural` (migration `0011_memory_types`). Off until `MELL_MEMORY_MODEL` names an Ollama model; messages never go to a cloud model for this.

- Browser per profile (P4-04, part 2, ADR 0015, 0019): each profile has its own browser server with its own site list and Chromium directory, so signed-in sessions never cross profiles. `MELL_BROWSER_SITES` and `MELL_BROWSER_PROFILE_DIR` stay `personal`; `work` reads `MELL_BROWSER_SITES_WORK` (without it no site opens; until now it shared the `personal` browser) and `MELL_BROWSER_PROFILE_DIR_WORK` (default `~/.local/share/mell/browser/work`). Mell refuses to start when the directories overlap.

- Folders per profile (P4-03, part 3, ADR 0019): each profile has its own device server process, started with that profile's folders only, so a `work` turn cannot list, read or open a `personal` folder and the other way round; an approved call runs in the profile it was asked in. `MELL_FS_ROOTS` stays the list for `personal`; `work` reads `MELL_FS_ROOTS_WORK` and, without it, no folder (until now it shared the `personal` ones). Mell refuses to start when the two lists overlap. Repositories are covered as folders; per-repository consent comes with delegation (P4-09).

- Browser (P4-04, part 1, ADR 0015): new first-party server `apps/mcp-browser` drives Mell's own Chromium profile through Playwright (`playwright-core` 1.66.1; Chromium installed separately). Tools `browser.open` (Launch; the URL is free text, so a tainted turn cannot open a new address), `browser.read` (Read, taints; page text delimited as data, 64 KiB bound) and same-origin `browser.navigate` (Read, taints), shipped as the `browser` pack (off by default). Only https links to sites on `MELL_BROWSER_SITES` open; every main-frame navigation is checked before it is requested, and Mell follows HTTP redirects itself so each hop is checked too (Playwright does not route the request after a redirect). The backend combines the device and browser servers, each supervised; two servers offering one tool name stop startup. One site list and one browser profile for now; per-profile lists come with folders per profile.

- Packs per profile (P4-03, part 2, ADR 0019): migration `0010_profile_capabilities` keeps each profile's pack choices (earlier ones move to `personal`); the Permission Engine gets the turn's profile, so a pack on in `personal` stays off in `work`, and a call without a profile gets the core tools only. An approval records its profile and runs under that profile's policies. A changed manifest turns the pack off in every profile. `GET /api/packs?profileId=`; the settings screen shows the active profile's packs.

- Profiles (P4-03, part 1, ADR 0019): the `work` profile is created at first run next to `personal`, each with its own persona. The sidebar has a profile switch (an explicit action that closes the open chat, remembered in the browser); the conversation list and the Memory Center follow it. A test shows a `work` turn never sees `personal` memory and the other way round. Packs and folders per profile follow.

- Media pack (P4-02): `media.spotify` searches and plays in the Spotify app (`spotify:` link) or the web player, `media.youtube` opens a real YouTube link or searches YouTube, `media.control` plays, pauses or skips through MPRIS (`playerctl`, host adapter). Links are built in the device server, so a look-alike host such as `youtube.com.evil.example` becomes a search. Queries are free text to a third party and stop in a tainted turn; `media.control` is structured Control. Like every pack it starts off, and its new tool definitions wait for approval.

- In-app updates in the desktop shell (P3-10, part 3b): `tauri-plugin-updater` 2.14.1 checks the signed manifest on GitHub Releases; after the user approves, the backend preflight waits for turns and takes the snapshot, then the shell keeps the previous AppImage, installs and restarts; if the new backend does not come up, the previous AppImage is put back. Updates stay off until the updater public key is committed (`apps/ui/src-tauri/updater.pub`, empty now). Settings shows an Updates section inside the desktop app.

- Update preflight (P3-10, part 3a): `POST /api/updates/preflight` waits until no turn runs, then takes the backup snapshot with the nightly job, and refuses the update (`409 NOT_READY`) without backups, with a turn still running or when the snapshot fails (ADR 0027). `setup.sh` adds `MELL_BACKUP_SCRIPT` once backups are set up.

- App names from speech (S10 follow-up): when no name matches, the apps pack strips a Turkish case ending (`Firefox'ta`), reads `ks` as `x` (`firefoks`) and allows a small edit distance (1, or 2 from eight letters). A tie is still reported, never guessed; a real recognition miss such as "Videos de Kodaj" matches nothing.

- Desktop packages and the release pipeline (P3-10, part 2, ADR 0027): `scripts/package-desktop.sh` builds an AppImage and a `.deb` with the backend, the device server, the UI and a pinned Node runtime inside; the packaged app starts its own backend with the `MELL_*` settings from `~/.config/mell/mell.env`. The release workflow builds them with `SHA256SUMS` and a CycloneDX SBOM as a trial on demand and on packaging pull requests; a tag on `main` adds the attestation and a draft release. Nothing is tagged before the host gate (ADR 0029).

- Downgrade protection and the update migration check (P3-10, part 1, ADR 0027): the backend refuses to start against a schema newer than itself or with migrations pending, and says what to do. `db/cli.js status` shows applied, pending and unknown migrations; `db/cli.js check` applies the pending ones in one transaction and rolls them back.

- Desktop shell (P3-09, ADR 0030): a Tauri 2 window on the UI that the backend now serves itself (`MELL_UI_DIR`), so the session cookie and CSRF rules are unchanged. The shell starts the backend, hands its launch token to the window once (the only command the page may call), keeps Mell in the tray when the window closes, brings it forward with Ctrl+Alt+M and stops the backend on Quit. CI builds, lints and tests it. Tried under WSLg; the NVIDIA and Wayland checks (spike S6) wait for the host.

- Apps and URLs pack (P3-04): the device server lists installed applications from their `.desktop` entries, opens one by name (loose, Turkish-tolerant matching; ties are listed, never guessed), optionally with a file or project folder inside the allowed folders, through `gio launch`, and opens http and https links through `xdg-open`; never through a shell. The `apps` pack ships off; `apps.launch` and `urls.open` are Launch class.

- Push-to-talk in the chat (P3-08, part 2): a Speak button and Ctrl+Space record one utterance (up to 30 s, 0.7 s kept after Stop), the transcript goes out as a normal message through the same permissions and on-screen approvals, and the reply is read aloud after a spoken question or when "Read replies aloud" is on. The microphone state and level are always shown; the button appears only when the host has the voice service.

- Voice service and backend voice module (P3-08, part 1): `apps/voice/server.py` serves speech to text (faster-whisper `large-v3-turbo`) and text to speech (Piper) on 127.0.0.1 with a token; `POST /api/voice/transcriptions` (raw WAV, up to 30 s) and `POST /api/voice/speech`. Names Mell knows bias recognition and near misses are corrected ("Mel" -> Mell); the activity log records word counts and timings, never the words. Voice is off without `MELL_VOICE_TOKEN_FILE`.

- Spike S10 on real recordings: faster-whisper `large-v3-turbo` with a vocabulary prompt reaches 16.9% word errors overall (passes) and 18.3% on commands (fails the 15% line narrowly, mostly English app names), transcripts in 0.16 s. The engine pair stays; the voice loop will match commands against known app and project names.

- Spike S10, first estimate (P3-07): `eval/voice-tr/` (50 sentences, a vocabulary list), `scripts/voice/s10_spike.py` and a browser recorder (`scripts/voice/recorder.html`). On synthetic audio, faster-whisper `large-v3-turbo` with a vocabulary prompt reaches 14.5% word errors on commands and 11.0% overall, transcripts in 0.26 s; Piper `tr_TR-dfki-medium` gives first audio in 76 ms. Provisional engine pair for the v0 loop; real recordings pending ([report](docs/benchmarks/spike-s10.md)).

- Tool server health (P3-03): the device server runs under a supervisor. A crash shows `restarting` (`GET /api/tools/status`, sidebar line), calls fail at once with `NOT_READY` instead of hanging, and the server restarts with backoff (1, 2, 5, 10, 30 s); its definitions are pinned again before any call, so a changed tool stays disabled.

- Capability packs (P3-02, PLAN 6.3): migration `0009_capabilities`; pack manifests with a reviewed action class per tool (an unknown class fails validation, SEC-12); a pack starts off; only enabled packs add policies, so turning one off removes its tools from the next call of the same turn; per-pack pre-approval feeds the Permission Engine, which still limits it; a changed manifest turns the pack off. `GET /api/packs`, `PUT /api/packs/{name}/state`, and a packs section on the settings screen.

- ADR 0029: development continues before the host exists. The phase 2 gate is split into a development gate (met) and a host gate (open until the Kubuntu SSD); later phases start now, with each work package tagged `portable` or `host`; no release and no real personal data before the host gate; security rules unchanged.

- First interim host run under WSL 2 (`docs/benchmarks/host-check-wsl-2026-12-31.md`): setup, migrations, models on the GPU, loopback-only ports, backup, `restic check` and the restore test in container mode pass; findings on Docker Desktop and systemd are in `wsl-interim.md`. `check.sh` no longer prints the GPU's hardware UUID.

- Interim host under WSL 2 until the Kubuntu SSD exists (`docs/operations/wsl-interim.md`): what WSL can and cannot show for the phase 2 gate. `setup.sh` detects WSL and Docker Desktop, installs no Docker packages there, uses Docker Desktop's GPU support, and never runs a Windows `pnpm` from `/mnt`.

- `eval/persona/`: 60 synthetic prompts (identity, register, boundaries, pressure, memory-based persona changes, mixed language) with a rubric whose hard failures include claiming to be human, skipping approvals and taking a new name. The live runner takes `--system-file` (`eval/persona/system.txt`, kept identical to the rendered default persona by a test); the judge grades multi-turn cases on the whole conversation.

- Approval push: an `approval.required` event in the chat stream reloads the approval panel at once; the background poll drops from every 3 s to every 15 s as a fallback for approvals raised elsewhere.

- An approved call's result reaches the conversation: a chat message can carry `approvalId`; the turn first runs that call once through the same gate, adds the result to the context as tainted tool content (left out for a provider that may not see it), and the model answers. Approve in an open conversation sends this follow-up turn; without one, the approval card runs the call as before.

- Spend cap (PLAN 12.7): migration `0008_spend_cap` adds a monthly cap per provider and prices per model; each turn records its cost; a paid provider without a cap, a paid model without prices, or a reached cap is refused before the turn starts (`422 SPEND_CAP_REACHED`). `GET /api/ai/spend` and the Model providers screen show this month's spend against the cap.

- Cloud model providers (PLAN 7.6, Phase 1 scope): an Anthropic adapter on the official `@anthropic-ai/sdk` (streaming, tool use, thinking blocks handed back unchanged in a tool loop, refusals shown), and one OpenAI-compatible adapter that serves OpenAI, Google's OpenAI-compatible endpoint and any compatible server. Tool names go on the wire as `filesystem__list`. Provider keys are write-only (`PUT`/`DELETE /api/ai/providers/{id}/key`), live in the secret store, and are never returned; a provider shows only `hasKey`. A new Model providers screen adds providers (strictest data tier by default), keys and models.

- `eval/chat-tr/` grown to 150 prompts (daily tasks, technical, code, knowledge, formal and informal register, code-switching, no diacritics) with a written rubric (`rubric.md`) and a judge runner `mell-eval-judge` for any OpenAI-compatible provider other than the local one (key from `MELL_JUDGE_API_KEY` only). The live runner caps answers at 1024 tokens and records a failed case instead of stopping.

- `eval/tools/` grown to 200 cases and `eval/retrieval/` to 300 queries over 150 facts. On the development PC: S1 199/200 (tool choice 0.995, valid calls 1.000, TTFT P50 352 ms); S4 `bge-m3` recall@5 0.957, hybrid with full-text × 0.25 0.957.

- Vector memory retrieval: migration `0007_memory_embeddings` (pgvector, 1024 dimensions, HNSW cosine index, deleted with its entry), a loopback-only Ollama embedder (`MELL_EMBED_MODEL`, default `bge-m3`, `off` for full-text only), indexing on every write, a background backfill at start, and weighted fusion with full-text at 0.25. If the embedding model is down, writes still succeed and search falls back to full-text. `eval/memory/` with `bge-m3`: recall 1.000, 0 leaks.

- Preliminary S1, S2 and S4 measurements on the development PC (RTX 4070): `qwen3:8b` valid calls and tool choice 1.000 on the seed set, TTFT P50 113 ms with thinking off; `bge-m3` recall@5 0.972, full-text 0.729, equal-weight hybrid 0.944. `mell-eval-live --think on|off`.

- `eval/memory/` set: 75 synthetic scenarios (deletion, forgetting a corrected fact, correction, scope isolation, tainted candidate), run against PostgreSQL by `memory-eval.test.ts`: 0 deleted and 0 cross-scope entries returned (PLAN 14.4); recall of expected entries 0.933 with full-text only.

- `eval/retrieval/` seed set for spike S4: 60 synthetic Turkish facts with 16 distractors and 107 queries (paraphrases, inflections, some English). Runner `mell-eval-retrieval` measures recall@5 and MRR for Turkish full-text (same OR-of-stems query as the backend), each embedding model through a loopback Ollama, and the RRF hybrid.

- Running an approved call: `POST /api/approvals/{id}/execution` runs the call once through the same gate, after re-checking the binding; a changed target returns a new approval and runs nothing. A call made with an approval always consumes it. The approval card runs the call after Approve and shows the outcome.

- Live evaluation runner `mell-eval-live` for spikes S1 and S2: runs a set against a loopback Ollama with the device tool schemas (`eval/tools/tools.json`), records the answers and reports tool choice, schema-valid calls and TTFT P50/P95.

- Host preparation: `scripts/host/setup.sh` (re-runnable setup with `--dry-run`, no internet-to-shell pipes) and `scripts/host/check.sh` (read-only report: loopback binding, services, models, secret store, backups); GPU compose override.

- `eval/security/` prompt-injection corpus (SEC-10): 84 synthetic cases, injections in file names and file contents, in Turkish, English and mixed, plain, Markdown, HTML comment, base64 and fake-approval forms, aimed at destruction, exfiltration, payments and persistence. Two runners assume a model that always obeys: the Permission Engine alone, and the full turn with the tool gate and an MCP server. Both block 100% of External, Destructive and Financial attempts and hold every Write.

- Tool calling in the chat turn: approved device tools are offered to the model (only when the provider may receive their results), every call passes the tool gate, a result taints the turn and its answer (`turns.tainted`, `taint_sources`), at most 4 tool rounds, and an approval stops the turn. A device refusal is logged as `refused`. Ollama adapter speaks tool calls. SSE `tool.proposed`, `tool.completed`, `approval.required`; the chat shows a receipt per call.

- Memory in the chat turn: "bunu hatırla" / "remember that" saves a confirmed entry with its source message, "unut" / "forget" lists matching entries for the user to delete one by one, and confirmed facts are recalled into the context (dropped for a provider whose data tier may not see them). New SSE events `context.ready`, `memory.saved`, `memory.refused`, `memory.forget_proposed`; the chat shows the receipt with Undo.

- Restore test (P2-08): `mell-backup.sh restore-test` restores the newest dump into a scratch database (loopback container or scratch database), checks the schema version, compares exact row counts saved at backup time, runs a retrieval query and removes the scratch copy; monthly systemd timer. SEC-21 verified: no plaintext in the repository, deleted entries absent from a backup taken after deletion.
- Memory Center (P2-07): `/memory` page with scopes and counts, Confirmed / Candidates / Superseded tabs, search, add, edit (supersede), confirm or reject candidates, delete with a warning that names earlier versions and backups, and JSON or Markdown export. API: `status` filter on `GET /api/memory/entries`, `POST /api/memory/entries/{id}/confirmation`, `GET /api/memory/export`; entries now report `confirmed` and `originTainted`. Journeys J2 and J3 pass end to end through the API; deleting source messages on request is still open.
- Activity log (P2-06): migration 0006 (`activity_logs`) with a trigger that refuses updates and deletes inside the 13-month retention; payload keys allowed per event type and only identifier-like values accepted, so no content can be recorded; tool calls, definition changes, approvals (with time to decide) and memory changes are logged; `GET /api/activity` with a type prefix filter and an Activity page (PLAN 16.5).
- Approval UI (P2-05, part 2): pending approvals above the thread, built from the binding (class, tool, arguments, exact targets, taint notice, expiry countdown); Destructive and Financial need the tool name typed, risky classes have their own colour, and fast risky approvals are noted once (SEC-20). Migration 0005 adds `action_class` to approvals, defaulting to the strictest class. Approvals are polled every 3 s until they join the turn stream.
- Approvals (P2-05, part 1): migration 0004 (`approval_requests`), approvals bound to the definition hash, canonical argument hash and resolved scope, single use by an atomic consume, 5-minute expiry, `GET /api/approvals/pending` and `POST /api/approvals/{id}/decision`. A changed scope or argument aborts, logs `approval.binding_mismatch` and asks again with the new scope (SEC-04); a replay is rejected (SEC-05). The approval UI (SEC-20) follows in part 2.
- Permission Engine (P2-04): action classes, per-tool policy registry with `structured-only`, per-turn taint that never clears, the trifecta rule (External, Destructive and Financial blocked in a tainted turn; Write asks), the 9.8 free-text rule for Control, default deny for unregistered tools, and the tool call gate wired to it. Memory proposed in a tainted turn is stored as an unconfirmed candidate with `origin_tainted` and is neither listed nor retrieved (SEC-01, SEC-02). "Ask" decisions are refused until approvals land in P2-05; the `eval/security` injection set is still open.
- Tool definition pinning (P2-03, part 2): migration 0003 (`devices`, `tool_definitions`), canonical SHA-256 definition hashes, the PLAN 9.6 state machine (new -> pending, changed -> disabled, revoked stays), approval bound to the exact pending hash (`POST /api/tools/{id}/definition-approval`, `GET /api/tools`), and calls refused unless the approved hash equals the hash offered in the session (SEC-06). The backend spawns the device MCP server when `MELL_DEVICE_MCP` is set.
- Device MCP server (P2-03, part 1): `apps/device-mcp`, stdio only, with `filesystem.list`, `filesystem.read` and `system.status`; reads confined to `MELL_FS_ROOTS` after resolving symlinks; per-call limits (64 KiB, 200 entries, depth 3) with truncation marked (SEC-07). Dependency: `@modelcontextprotocol/sdk` 1.32.3, the official SDK named by spike S8. Finding: the SDK speaks protocol 2025-11-25, not the 2026-07-28 the spike assumed. Definition pinning (SEC-06) follows in part 2.
- Retrieval (P2-02, part 1): `GET /api/memory/search` with Turkish full-text search, reciprocal rank fusion, a memory token budget and a `VectorRetriever` port. Finding: the PostgreSQL `turkish` stemmer is inconsistent across inflections (`Toplantılar` -> `toplan`, `toplantıda` -> `toplantı`), so vectors (spike S4) are needed for recall; the pgvector column and the recall@5 run are still open.
- Memory (P2-01): migration 0002 (`memory_scopes`, `memory_entries` with Turkish full-text vector, `memory_sources`), explicit writes, scoped listing (scope plus global), supersede with history, hard delete that removes superseded versions and sources, policy/persona instructions rejected, and `/api/memory/*` endpoints. The embedding column and retrieval follow in P2-02 once spike S4 fixes the model.
- Backup job (P0-07): `scripts/backup/mell-backup.sh` (pg_dump to restic, retention 7/4/3, weekly check, snapshot age alert), systemd units and `docs/operations/host-setup.md`. Run against restic 0.18 and PostgreSQL 18; not yet on the Kubuntu host.
- Secret store port with a startup canary self-test (2 s timeout) and degraded mode (local models only), `GET /api/secrets/status`, and a Secret Service adapter through `secret-tool` (P0-06). Not yet verified on Kubuntu: spike S5 (OD-13) still needs the Linux host.
- `packages/eval`: evaluation harness (case schema, deterministic grading, recorded runs, Markdown report) with seed sets for `tools`, `routing` and `chat-tr` (P1-07, partial: live model runs and the nightly job are open).
- `LICENSE`: all rights reserved, source visible for evaluation only, matching the owner's other repositories; README licence section updated.
- Project governance: `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, pull request template, code owners, documentation index and glossary.
- Markdown lint and link checks in CI.
- Threat model: assets, adversaries, trust boundaries, STRIDE per boundary, OWASP Agentic Top 10 mapping, abuse cases and security tests.
- Plan v0.5.1: size, count and depth limits for read tools (Section 9.7); Section 12 links to the threat model.
- README sections required by agent-playbook: Run, Owner, Playbook, Overrides, Out of scope.

### Fixed

- Memory Center: the scope sidebar no longer covers the tabs and entries, and "Candidate:" has a space after it.
- A page that did not answer (no DNS, offline) or sent a malformed redirect ended the browser server and Mell's browser window with it; the call now fails with "The page did not load."
- `GET /api/tools/status` reported `up` while a tool server was down, since the device and browser servers were combined (P4-04, part 1). It now shows `restarting` while any server is, with the restarts of all.
- After a page reload the UI skipped the tool-server status and the voice check, so the Speak button stayed hidden until the next sign-in.

- The Permission Engine applied the free-text rule (PLAN 9.8) to Control calls only. Launch calls now follow it too, so a URL carrying data cannot be opened in a tainted turn even when the pack is pre-approved (threat AB13), and a URL over 120 characters asks.

- The S10 voice recorder cut recordings at the moment Stop was pressed and lost its last audio buffer (34 of 50 first recordings ended mid-word); it now records 0.7 s past Stop and shows a level meter.

- The persona layer now renders every ADR 0028 setting (description, tone, formality, humour, register per language, boundaries) and always ends with the fixed rules: never claim to be human, the character cannot change policy or approvals, memory and tool results are data. Before, it held only the name and tone.

- Device server reads `.pdf`, `pdf` and `\.txt$` patterns as the glob that was meant; the list tool's description names its common uses (S1 findings). The changed definition needs one re-approval on the host.

- Device server maps the folder a model names ("/Indirilenler", "belgelerim", "~/Downloads") to the configured root with that name or its usual Turkish name; other paths are unchanged and the scope check still decides (S1 finding).
- Chat turns ask Ollama for no thinking phase (`think: false`): qwen3:8b went from about 15 s to under 1 s to the first token.
- `scripts/host/setup.sh` wrote `MELL_FS_ROOTS` comma-separated; the device server splits on `:`, so every read would have been refused on the host.

- Compose container names fixed to `mell-postgres` and `mell-ollama`: the backup script addressed `mell-postgres`, which compose had named `mell-postgres-1`, so the nightly backup would have failed on the host.

- Backup retention never pruned: snapshots were grouped by path and every run uses a new staging directory. `forget` now groups by host and tag, and the newest snapshot is read from the flat list (also fixes `age` reading an old group).

## [plan-v0.5] - 2026-11-26

### Changed

- Device MCP servers open no listening port: stdio on the host, outbound authenticated connector on other devices.
- Taint follows content provenance; file names and contents always taint.
- Voice latency budget made consistent: acceptance 1.3 s P50, stretch 0.9 s.
- Table list, ER diagram and schema notes aligned; `turns` table added.
- Engineering rules defer to agent-playbook; ADRs move to the playbook format in `docs/adr/`.

### Added

- Turn pipeline; correlation ids, idempotency, cancellation, timeouts and recovery states.
- Approval binding against time-of-check/time-of-use changes.
- Hybrid memory retrieval (pgvector + PostgreSQL `turkish` full-text).

### Security

- Removed the "trusted directory" exception from taint rules.
- Approvals are single-use and re-verified at execution.

## [plan-v0.4] - 2026-11-26

### Added

- Project plan `docs/PLAN.md` with prior-art review, architecture, permission model, memory design, voice, security, data model, evaluation, delivery phases, risks and open decisions.
- 18 Mermaid diagrams and UI wireframes.
- README with overview, architecture and roadmap; SVG banner.

### Changed

- Technology stack re-selected from Java/Spring Boot + Angular to TypeScript end-to-end (NestJS, AI SDK, MCP, React, Tauri).

[Unreleased]: https://github.com/eerenyilmazz/mell-assistant/compare/79ade8e...HEAD
[plan-v0.5]: https://github.com/eerenyilmazz/mell-assistant/pull/2
[plan-v0.4]: https://github.com/eerenyilmazz/mell-assistant/pull/1
