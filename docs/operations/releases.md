# Releases, Updates and Upgrades

Design specification for [ADR 0027](../adr/0027-releases-and-updates.md).

## 1. Versioning

- SemVer: `0.MINOR.PATCH` until v1.0. During `0.x`, a minor release may contain breaking changes; the changelog marks them.
- Version tags are created on `main` only, after CI is green. Commit messages follow Conventional Commits, and the changelog is generated from them.
- The database schema version is the latest applied migration. The app and the schema are checked against each other at startup.

## 2. Release pipeline

```mermaid
flowchart LR
    TAG["Tag vX.Y.Z on main"] --> CI["CI from lockfile<br/>tests + eval smoke set"]
    CI --> B["Build AppImage and .deb"]
    B --> S["Updater signature<br/>(protected CI environment)"]
    B --> SB["CycloneDX SBOM"]
    B --> AT["Artifact attestation"]
    S --> GR["GitHub Release<br/>SHA256SUMS, notes"]
    SB --> GR
    AT --> GR
```

Every release must have:

- a changelog entry
- a migration list
- an evaluation result for any model, Ollama or provider change
- a rollback note

How it is built (`.github/workflows/release.yml`):

- `scripts/package-desktop.sh` builds the backend, the device server and the UI, copies their production dependencies as plain folders, adds Node (pinned version, checked against nodejs.org's `SHA256SUMS`) and makes the AppImage and the `.deb` with `tauri build`.
- The packaged app starts its own backend and reads `MELL_*` settings from `~/.config/mell/mell.env`; variables already set win. Other keys in the file are ignored.
- A manual run, or a pull request that changes packaging, builds everything as a trial and keeps it for 14 days as a workflow artifact. Nothing is published.
- A tag `v*` that is on `main` adds the attestation and publishes a **draft** release with the packages, `SHA256SUMS` and the CycloneDX SBOM. ADR 0029: no tag before the host gate.
- The updater signature: `TAURI_SIGNING_PRIVATE_KEY` and its password as CI secrets; the public key in `apps/ui/src-tauri/updater.pub`. Until the owner creates the key pair, the file is empty and the app reports that updates are not set up.

A local trial build under WSL or on the host: `MELL_NODE_BINARY="$(command -v node)" scripts/package-desktop.sh`.

## 3. Updating the host

```mermaid
sequenceDiagram
    autonumber
    participant M as Mell
    participant GH as GitHub Releases
    actor U as User
    M->>GH: Check for update (outbound HTTPS)
    GH-->>M: Manifest + signature
    M->>M: Verify signature (mandatory)
    M->>U: Changelog, migrations, approval
    U->>M: Approve
    M->>M: Wait until no turn or plan is running
    M->>M: Backup snapshot (ADR 0025)
    M->>M: Install and restart
    M->>M: Migrations, health and self-checks
    alt Checks fail
        M->>M: Reinstall previous AppImage, restore snapshot if needed
        M->>U: Report rollback
    end
```

The previous AppImage is kept until the next successful update.

Steps 5 and 6 are the backend's preflight, `POST /api/updates/preflight`, which the shell calls after the user approves: it waits up to a minute for running turns to end, then runs the nightly backup job (`MELL_BACKUP_SCRIPT` with `~/.config/mell/backup.env`). It fails closed: with backups not set up, a turn still running or a failed snapshot, the update does not start.

Schema checks (`apps/backend/dist/db/cli.js`, with `MELL_DATABASE_URL` set):

| Command | What it does |
| --- | --- |
| `status` | Prints the applied, pending and unknown migrations as JSON. Reads only. |
| `check` | Applies every pending migration of this build in one transaction and rolls it back. Exit code 1 if one fails or the schema is newer than the build. The updater runs the new release's `check` before installing. |
| `up` | Applies the pending migrations, after the backup snapshot. |

The backend refuses to start when the schema is newer than itself (downgrade protection) or when migrations are pending, and says which.

## 4. Component upgrades

| Component | Pinned as | Upgrade rule |
| --- | --- | --- |
| npm dependencies | Lockfile; minimum release age (PLAN.md 6.8) | Renovate weekly, grouped; security fixes as soon as they pass the age rule or after a manual review |
| Node | LTS major | Next LTS after its first point release; full test suite |
| PostgreSQL + pgvector | Image digest; major version | Major upgrade by dump and restore into the new version after a manual restore drill; minor upgrade by digest bump |
| Ollama | Version | Tool-call contract suite and Turkish chat set must pass (PLAN.md 7.4) |
| Local models | Model digest | Full evaluation run; the result is recorded in `docs/benchmarks/` |
| Cloud models | Model id per provider | Evaluation smoke set; providers retire models, so the registry warns before an end-of-life date |
| Coding agents (Claude Code, Codex) | CLI or SDK version | Adapter contract tests (ADR 0014) |
| Playwright and Chromium | Version | Browser pack tests and recipe preconditions on a sample set |
| Kubuntu | 26.04 LTS | Move to the next LTS before April 2029, after a backup and restore drill |
| Docker images | Digest | Renovate PR; no `latest` tags |

## 5. Release checklist

- [ ] CI green on the tag; evaluation smoke set passed
- [ ] Migrations reviewed; each down migration tested in CI
- [ ] Changelog states breaking changes and manual steps
- [ ] SBOM and attestation attached; checksums published
- [ ] Rollback path written in the release notes
- [ ] For security-relevant changes: the threat model is updated in the same release
