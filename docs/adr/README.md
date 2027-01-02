# Architecture Decision Records

Decisions that are expensive to reverse. Format and approval flow come from agent-playbook:

- Format: [`templates/software/architecture-decision-record.md`](https://github.com/eerenyilmazz/agent-playbook/blob/main/templates/software/architecture-decision-record.md)
- Approval: [`roles/decision-maker/adr-approval.md`](https://github.com/eerenyilmazz/agent-playbook/blob/main/roles/decision-maker/adr-approval.md)

Rules: files are named `NNNN-short-title.md`, numbered sequentially and never reused; at most one page; accepted ADRs are immutable and are changed only by a superseding ADR.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| 0001 | [TypeScript end-to-end; modular monolith on NestJS](0001-typescript-end-to-end-nestjs-monolith.md) | accepted |
| 0002 | [PostgreSQL with pgvector as the single data store](0002-postgresql-pgvector-single-store.md) | accepted |
| 0003 | [First-party MCP servers for tool and device integration](0003-first-party-mcp-servers.md) | accepted |
| 0004 | [Permission enforcement outside the model; content-based taint](0004-permission-engine-and-content-based-taint.md) | accepted |
| 0005 | [Explicit-only memory writes in v0.1; scoped memory](0005-explicit-scoped-memory-writes.md) | accepted |
| 0006 | [Manual model selection before automatic routing](0006-manual-model-selection-first.md) | accepted |
| 0007 | [Defer Redis, Tauri, voice and external actions beyond v0.1](0007-defer-redis-tauri-voice-external-actions.md) | accepted |
| 0008 | [Authenticated localhost backend and loopback-only services](0008-authenticated-localhost-loopback-services.md) | accepted |
| 0009 | [Device connectivity without listening ports](0009-device-connectivity-without-listening-ports.md) | accepted |
| 0010 | [Bind approvals to a verified fingerprint](0010-bind-approvals-to-verified-fingerprint.md) | accepted |
| 0011 | [Svelte 5 for the frontend](0011-svelte-5-frontend.md) | accepted |
| 0012 | [Capability packs and the Control action class](0012-capability-packs-and-control-class.md) | accepted |
| 0013 | [Single Linux host](0013-single-linux-host.md) | accepted |
| 0014 | [Orchestrator role and delegation to coding agents](0014-orchestrator-and-coding-delegation.md) | accepted |
| 0015 | [Browser capability pack](0015-browser-pack.md) | accepted |
| 0016 | [Recipes: learned workflows as reviewed, pinned data](0016-recipes.md) | accepted |
| 0017 | [Proactive tasks: heartbeat and schedules](0017-proactive-tasks.md) | accepted |
| 0018 | [Telegram as the remote channel](0018-telegram-channel.md) | accepted |
| 0019 | [Profiles separate work and personal](0019-profiles.md) | accepted |
| 0020 | [Kubuntu 26.04 LTS with Plasma on Wayland](0020-kubuntu-lts-plasma-wayland.md) | accepted |
| 0021 | [No commits by Mell in the work profile](0021-no-commits-in-work-profile.md) | accepted |
| 0022 | [Every provider, free and paid, behind data-policy tiers](0022-multi-provider-models-with-data-tiers.md) | accepted |
| 0023 | [Plan-then-execute with a quarantined reader](0023-plan-then-execute-and-quarantined-reader.md) | accepted |
| 0024 | [Approval design against approval fatigue](0024-approval-design-against-fatigue.md) | accepted |
| 0025 | [Data lifecycle: retention, encrypted backups and real deletion](0025-data-lifecycle-backup-and-deletion.md) | accepted |
| 0026 | [Secrets management and rotation](0026-secrets-management.md) | accepted |
| 0027 | [Releases, signed updates and upgrades](0027-releases-and-updates.md) | accepted |
| 0028 | [Persona engine separate from memory](0028-persona-engine.md) | accepted |
| 0029 | [Development continues before the host exists](0029-development-before-the-host.md) | accepted |
| 0030 | [The desktop window loads the UI from the backend's origin](0030-desktop-shell-loads-the-backend-origin.md) | accepted |
| 0031 | [Mell proposes improvements to itself; the owner approves each one](0031-reviewed-self-improvement.md) | accepted |
