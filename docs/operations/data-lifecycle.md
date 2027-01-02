# Data Lifecycle: Retention, Backup, Restore and Deletion

Design specification for [ADR 0025](../adr/0025-data-lifecycle-backup-and-deletion.md). Commands and step-by-step procedures go into the Phase 3 runbook once they exist; this page defines what they must achieve.

## 1. Retention

| Data | Where | Kept | After that |
| --- | --- | --- | --- |
| Conversations and messages | `conversations`, `messages` | Until the user deletes them | — |
| Memory entries, including superseded versions | `memory_entries`, `memory_sources` | Until the user deletes them; superseded versions stay for history (PLAN.md 10.4) | User can purge history per entry |
| Rejected memory candidates (Phase 4) | Candidate table | 30 days | Hard delete |
| Raw tool results (file text, page text, agent output) | `messages` (tool role) | 30 days | Replaced by size and hash |
| Activity log (content-free) | `activity_logs` | 13 months | Hard delete, oldest first |
| Model usage log | `model_usage_logs` | 13 months | Aggregated per month, rows deleted |
| Approvals, with the text of an asked file write and up to 4,000 characters it removes | `approval_requests` | 13 months | Hard delete |
| Application logs (content-free) | journald | 14 days | Vacuumed |
| Delegation worktrees | Mell data directory | Until the diff is applied or rejected, at most 7 days | Removed |
| Mell browser profile | Mell data directory | Until the user clears it, per site | — |
| Voice audio (Phase 5) | Not stored | — | Only transcripts are kept, as messages |
| Telegram messages | `messages` only | As messages | — |
| Backups | restic repository | 7 daily, 4 weekly, 3 monthly | Pruned |

Retention values are configuration. Shortening one applies at the next nightly cleanup job; that job is idempotent and logs counts only.

## 2. Deletion

| Request | What is removed | What remains |
| --- | --- | --- |
| Forget a memory entry | Entry, all its superseded versions and sources, embeddings, candidates citing it | One activity entry: id and time |
| Forget and delete sources | Additionally the messages the entry came from | Same |
| Delete a conversation | Messages, raw tool results, turn records; memory entries keep working if confirmed, and their source links show "source deleted" | Activity entries (content-free) |
| Delete a profile | Everything owned by the profile, including its browser profile and pack tokens | Activity entries |
| Delete everything | Database dropped and re-created, Mell data directory and secrets removed | Backups until they expire; the user can also delete the restic repository |

Deleted data disappears from local backups within the backup retention, at most about three months; the UI says this when confirming a deletion. The deleted-entry leakage test (PLAN.md 14.4) also runs against a database restored from a backup taken after the deletion.

## 3. Backup

```mermaid
flowchart LR
    T["systemd timer<br/>daily 03:30"] --> D["pg_dump<br/>custom format"]
    D --> R["restic backup<br/>encrypted, deduplicated"]
    C["Config, recipes export,<br/>pinned tool definitions"] --> R
    R --> L[("Local repository<br/>second disk or external drive")]
    R -.->|"optional"| O[("Off-site repository<br/>user's choice")]
    R --> P["restic forget --prune<br/>7 daily · 4 weekly · 3 monthly"]
    P --> V["restic check<br/>weekly"]
```

| Included | Excluded, and why |
| --- | --- |
| Database dump (all profiles, memory, recipes, settings) | Browser profile sessions: sign-ins are re-done; smaller blast radius if a backup leaks |
| Mell configuration (no secrets) | Model files: re-downloadable by pinned digest |
| Pinned tool definitions | Delegation worktrees: temporary |
| | Secret store: re-entered from the inventory in [secrets.md](secrets.md) |

- The restic password is kept in the Secret Service store and as an offline paper copy. Without it, backups cannot be read.
- A failed backup, or a newest snapshot older than 36 hours, raises a health alert (see [observability.md](observability.md)).
- A snapshot is also taken before every update (ADR 0027) and before every PostgreSQL or OS upgrade.

## 4. Restore

| Target | Value |
| --- | --- |
| Recovery point objective (RPO) | 24 hours, or the last pre-update snapshot |
| Recovery time objective (RTO) | 2 hours from a working OS |

**Automated restore test (monthly).** The newest snapshot is restored into a scratch PostgreSQL container bound to `127.0.0.1` with a random port. The test runs migrations to check the schema version, compares row counts with the source, runs one retrieval query, then destroys the container. The result is recorded in the activity log and shown on the health page.

**Manual drill.** Before every PostgreSQL major or Kubuntu upgrade, and at least twice a year, a full restore is done on the host from the external drive, following the runbook. The time taken is recorded against the RTO.

## 5. Legal frame (not legal advice)

- **Personal profile.** KVKK Article 28/1(a) excludes processing by a natural person solely for activities about themselves or family members living in the same home, provided the data is not given to third parties and data-security obligations are met. Mell stays inside that frame for `personal`: local storage, no sharing, and the controls in PLAN.md 12. A request to a cloud provider passes data to a third party, which is one reason for data tiers (PLAN.md 7.6) and per-provider consent.
- **Work profile.** Employer data stays under the employer's responsibility. Mell's role is to keep it separate (ADR 0019), avoid commits (ADR 0021) and send it only to providers the profile allows.
- **People mentioned in memory.** The same deletion tools apply when someone asks for their data to be removed.
