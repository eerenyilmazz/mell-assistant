# 0026. Secrets management and rotation

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Mell will hold:

- API keys for many providers (ADR 0022)
- OAuth tokens for capability packs
- a Telegram bot token (ADR 0018)
- a backup password (ADR 0025)
- its own database and session secrets
- coding-agent credentials (ADR 0014)
- an update-signing key for releases (ADR 0027)

PLAN.md 12.5 said only "environment variables or an OS secret store".

On Kubuntu 26.04 (ADR 0020), KWallet provides the freedesktop Secret Service API. In Plasma 6 this is served by `ksecretd`, and libsecret clients can use it. Plasma's KWallet PAM module can unlock the wallet at login.

## Decision

1. **One store:** the Secret Service API.
   - It is backed by KWallet and unlocked at login through PAM.
   - The backend reads secrets through a small `SecretStorePort`; the Node library is chosen in OD-13.
   - Secrets never live in the repository, `.env` files, the database, prompts or logs.
2. **Inventory, scope and rotation** for every secret are listed in [operations/secrets.md](../operations/secrets.md). Rotation happens on suspicion at once, and on a schedule for long-lived keys.
3. **Locked store:** if the store is locked or unavailable at startup, Mell starts in a degraded mode — local models only, no packs, no channel — and asks the user to unlock it. It never falls back to plaintext.
4. **Secrets for containers** are rendered at start into `$XDG_RUNTIME_DIR` (tmpfs, mode 0600) and mounted as Docker secrets. They are never baked into images or Compose files.
5. **Delegated agents** receive only their own provider credential, scoped and short-lived where the provider supports it. No other secret enters the sandbox (ADR 0014).
6. **The Telegram approval PIN** is stored as an Argon2id hash in the database, not as a secret.
7. **The release-signing private key** exists only as a CI secret, in a protected environment with a required reviewer. The public key is committed.

## Options

- Environment variables — simple, but visible to every child process and easy to leak into logs and crash dumps.
- An encrypted file with a master password — duplicates what the desktop already provides.
- **Secret Service via KWallet** — chosen.

## Consequences

- **+** Secrets sit in one audited place, unlocked with the user's session.
- **−** Mell needs an unlocked desktop session; headless start runs in degraded mode.
- **−** KWallet's Secret Service backend has had bugs across Plasma releases. A startup self-test writes and reads a canary secret.

## Risk

Medium if misconfigured. Mitigated by the self-test and the fail-closed degraded mode.

## Rollback

`SecretStorePort` allows another backend, such as KeePassXC's Secret Service, without code changes elsewhere.
