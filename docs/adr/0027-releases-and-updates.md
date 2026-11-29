# 0027. Releases, signed updates and upgrades

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Mell runs unattended on one host and depends on several components:

- Node, PostgreSQL with pgvector, Ollama and its models
- the coding-agent CLIs
- Kubuntu itself

A bad update can corrupt data or break the security model, and a tampered update is a supply-chain attack (PLAN.md 6.8). Tauri's updater verifies every artifact against an embedded public key, and this check cannot be disabled.

## Decision

1. **Versioning:** SemVer, `0.x` until v1.0. Conventional Commits drive the changelog. Releases are cut from tags on `main` only.
2. **Build in CI from the tag**, from the lockfile. Each release is published as a GitHub Release with:
   - the AppImage and the `.deb`
   - `SHA256SUMS`
   - the Tauri updater signature
   - a CycloneDX SBOM
   - a GitHub artifact attestation
3. **In-app updates** use the Tauri updater over outbound HTTPS. Before installing, Mell:
   1. takes a backup snapshot (ADR 0025)
   2. checks that the release's migrations apply to the current schema
   3. shows the changelog
   The update needs the user's approval. Mell never updates during an active turn or plan.
4. **Migrations** are forward-only in production and each has a tested down migration in CI.
   - The app refuses to start against a schema newer than itself (downgrade protection).
   - Rollback means reinstalling the previous AppImage. If a migration is not reversible in practice, the pre-update snapshot is restored.
5. **Pinned components**:
   - Docker images by digest
   - the Ollama version and model digests
   - the PostgreSQL major version
   - the Node LTS major version
   Each upgrade is deliberate, follows the procedure in [operations/releases.md](../operations/releases.md), and is gated by the evaluation sets.
6. **Signing key rotation:** a new public key is shipped in a release signed with the old key, and the old key is retired afterwards. Old clients cannot verify a new key otherwise.

## Options

- `git pull` and build on the host — puts build tooling and network fetches on the production machine.
- An OS package repository — more infrastructure than one host needs.
- **Signed GitHub Releases with the Tauri updater** — chosen.

## Consequences

- **+** Every installed build is traceable to a tag, an SBOM and an attestation.
- **+** Updates are reversible through snapshots and the previous AppImage.
- **−** Release engineering work in Phase 3. Updater support for the `.deb` is checked then; the AppImage is the updater target.

## Risk

Medium during upgrades. Mitigated by the pre-update snapshot, migration checks and evaluation gates.

## Rollback

Reinstall the previous release and restore its snapshot.
