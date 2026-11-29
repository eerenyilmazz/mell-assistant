# 0025. Data lifecycle: retention, encrypted backups and real deletion

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

PLAN.md 10.5 promises export and "automated PostgreSQL backups", and 10.4 promises that deletion removes the entry, its embedding and derived data. Three things were not defined:

- how long each kind of data lives
- where backups go and how they are protected
- how "forget this" interacts with append-only logs, superseded revisions and backups

Mell also processes data about other people (contacts, colleagues) and, in the `work` profile, the employer's data.

## Decision

1. **Retention per data type** is defined in [operations/data-lifecycle.md](../operations/data-lifecycle.md). The defaults:
   - keep what the user owns until the user deletes it
   - expire operational data (raw tool results, logs, worktrees) automatically
2. **Logs and audit are content-free.** `activity_logs`, `model_usage_logs` and application logs hold ids, classes, sizes and hashes, never message or memory text. Deleting content therefore never requires rewriting the append-only log.
3. **Forget means hard delete**:
   - the memory entry, all of its superseded versions and sources, embeddings and candidates that cite it
   - optionally the source messages, if the user also asks for them
   - one activity entry records only the id and the time
4. **Backups** run daily with restic.
   - They are encrypted, deduplicated, and stored on a second local disk or an external drive.
   - An optional off-site copy goes to storage the user chooses.
   - Retention: 7 daily, 4 weekly and 3 monthly snapshots. Deleted data therefore disappears from every backup within about three months, and the UI says so.
   - Not backed up: browser profile sessions, model files, delegation worktrees and the secret store.
5. **Recovery targets:** RPO 24 hours, RTO 2 hours.
   - An automated monthly restore test restores into a scratch database and checks it.
   - A manual drill runs before every PostgreSQL or OS upgrade.
6. **Legal frame (not legal advice):** Turkish KVKK Article 28/1(a) excludes processing by a natural person solely for activities about themselves or family members living in the same home, provided the data is not given to third parties and data-security obligations are met.
   - Mell is built to stay within that frame for `personal`: local storage, no sharing, security controls.
   - Sending data to a cloud provider is a transfer to a third party. That is one more reason for the data tiers (ADR 0022) and consent.
   - `work` data remains under the employer's responsibility (ADR 0021).

## Options

- `pg_dump` files only — simple, but there is no encryption, deduplication or retention without extra scripting.
- pgBackRest or WAL archiving — point-in-time recovery, but more than a single-user host needs.
- **restic over a nightly `pg_dump`** — chosen. It is a host tool, not a repository dependency.

## Consequences

- **+** "Forget" is real and bounded in time, including backups.
- **+** A stolen backup drive exposes nothing without the restic password.
- **−** Up to 24 hours of data can be lost. Acceptable for one user; a pre-upgrade backup closes the gap during upgrades.

## Risk

Low. Restore is tested before it is needed.

## Rollback

Change the retention values in configuration. Snapshots already taken follow their old policy until they expire.
