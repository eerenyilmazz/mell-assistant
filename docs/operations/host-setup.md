# Host Setup and Backup Job

Runbook for the single Linux host (ADR 0013). It covers the backup job from [data-lifecycle.md](data-lifecycle.md) section 3; more host steps are added as phases need them.

## 1. Backup

| Item | Value |
| --- | --- |
| Script | `scripts/backup/mell-backup.sh` with `backup`, `check` and `age` |
| Units | `infrastructure/systemd/mell-backup.{service,timer}` (daily 03:30), `mell-backup-check.{service,timer}` (Sundays 05:00) |
| Retention | 7 daily, 4 weekly, 3 monthly (`restic forget --prune`) |
| Alert | `age` exits non-zero when the newest snapshot is older than 36 hours |

### Install

1. Install `restic` and Docker; run `docker compose -f infrastructure/docker-compose.yml up -d`.
2. Create the repository on the second disk or external drive: `restic init -r /mnt/backup/mell --password-file ~/.config/mell/restic-password`. The password file is mode 0600; keep an offline paper copy.
3. Create `~/.config/mell/backup.env` (mode 0600) with `MELL_BACKUP_REPO=/mnt/backup/mell` and `MELL_RESTIC_PASSWORD_FILE=/home/<user>/.config/mell/restic-password` (an absolute path; `%h` is not expanded in env files). Optional: `MELL_PG_DUMP`, `MELL_BACKUP_PATHS` (configuration and pinned tool definitions, no secrets).
4. Copy the units to `~/.config/systemd/user/`, then `systemctl --user daemon-reload` and `systemctl --user enable --now mell-backup.timer mell-backup-check.timer`.

### Verify

```bash
systemctl --user start mell-backup.service   # creates a snapshot
restic -r /mnt/backup/mell --password-file ~/.config/mell/restic-password snapshots
systemctl --user start mell-backup-check.service   # restic check, must report no errors
```

### Rollback

`systemctl --user disable --now mell-backup.timer mell-backup-check.timer`. The repository is left untouched.

### Status

The script was run against restic 0.18 and PostgreSQL 18: snapshot created, `restic check` clean, failing dump and missing password file exit non-zero. The systemd units and the restore test (P2-08) have not run on the Kubuntu host yet.
