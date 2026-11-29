# Secrets: Inventory, Storage and Rotation

Design specification for [ADR 0026](../adr/0026-secrets-management.md).

## 1. Storage rules

- One store: the Secret Service API, backed by KWallet on Kubuntu 26.04 and unlocked at login through PAM. The backend reaches it through `SecretStorePort` (library: OD-13).
- Secrets are referenced by id everywhere else: database rows, configuration, logs.
- Never in the repository, `.env` files, the database, prompts, model context, logs, crash reports or backups.
- At startup Mell writes and reads a canary secret. If that fails, Mell starts in **degraded mode**: local models only, no capability packs, no channel, no delegation. A banner asks the user to unlock the store.
- Containers get secrets as files rendered into `$XDG_RUNTIME_DIR` (tmpfs, mode 0600), mounted as Docker secrets and removed on stop.
- A secret field in the UI is write-only: it can be replaced or deleted, never displayed.

## 2. Inventory

| Secret | Used by | Scope | Rotation | Revocation |
| --- | --- | --- | --- | --- |
| Cloud provider API keys (one per provider) | `ai` module | One provider; spend cap set at the provider where possible | On suspicion at once; review every 180 days | Provider console |
| OAuth refresh tokens (Spotify, others) | Capability packs | Least scopes the pack declares (PLAN.md 9.8) | Refreshed by the protocol; re-consent on scope change | Provider account page, then delete in Mell |
| Telegram bot token | `channel` module | One bot | On suspicion at once | BotFather revoke, then replace |
| Telegram approval PIN | `channel` module | Approvals over Telegram | User-chosen; change any time | Stored only as an Argon2id hash in the database |
| Backend session secret | Backend ↔ UI authentication | Local sessions | On suspicion; re-generated on reinstall | Rotation logs out every session |
| PostgreSQL password | Backend ↔ database | Loopback only | Yearly or on suspicion | `ALTER ROLE`, then update the store |
| restic repository password | Backup job | Backups | Only if exposed: `restic key add` then `restic key remove` | Paper copy updated |
| Coding-agent credentials | Delegated agents | Passed only to the agent's own process in the sandbox; short-lived where supported | Per the provider | Provider console |
| Release-signing private key | CI release job only | Update signatures | On suspicion; see ADR 0027 for the two-step rotation | CI secret deleted; new key shipped |
| GitHub tokens (CI) | Workflows | Least permissions per workflow | GitHub-managed, short-lived | — |

## 3. Leak response

1. Turn on the relevant kill switch (PLAN.md 12.9): cloud, channel, delegation or packs.
2. Revoke at the provider, then replace in the store.
3. Review provider usage and Mell's activity log for the exposure window.
4. If the secret reached the repository, rotate it first. History rewriting needs the owner's approval (AGENTS.md); rotation makes the leaked value useless anyway.
5. Record a short incident note in `docs/security/` with the cause and the fix.

## 4. Prevention checks

| Check | Where |
| --- | --- |
| Secret scanning on every push (GitGuardian and GitHub secret scanning) | CI |
| Log redaction list (`authorization`, `cookie`, `apiKey`, `token`, `password`, `secret` and their variants) with a unit test that a planted secret never appears in output | Phase 0 |
| A test that model context never contains a value from the store | Phase 1 (SEC-22) |
| Docker Compose files contain no secret values | CI lint |
