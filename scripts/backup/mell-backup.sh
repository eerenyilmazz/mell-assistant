#!/usr/bin/env bash
# Mell backup (docs/operations/data-lifecycle.md 3). Subcommands: backup | check | age
# Needs: restic, and a PostgreSQL reachable by the command in MELL_PG_DUMP.
# Env: MELL_BACKUP_REPO, MELL_RESTIC_PASSWORD_FILE (path; the password never goes in argv or env),
#      MELL_PG_DUMP (default: docker exec -i mell-postgres pg_dump -Fc -U mell mell),
#      MELL_BACKUP_PATHS (extra config paths, space separated, no secrets).
set -euo pipefail
umask 077

: "${MELL_BACKUP_REPO:?set MELL_BACKUP_REPO}"
: "${MELL_RESTIC_PASSWORD_FILE:?set MELL_RESTIC_PASSWORD_FILE}"
[ -r "$MELL_RESTIC_PASSWORD_FILE" ] || { echo "password file not readable" >&2; exit 1; }
export RESTIC_REPOSITORY="$MELL_BACKUP_REPO"
export RESTIC_PASSWORD_FILE="$MELL_RESTIC_PASSWORD_FILE"
pg_dump_cmd="${MELL_PG_DUMP:-docker exec -i mell-postgres pg_dump -Fc -U mell mell}"
max_age_hours="${MELL_BACKUP_MAX_AGE_HOURS:-36}"

backup() {
  local tmp
  tmp="$(mktemp -d)"
  trap "rm -rf '$tmp'" EXIT
  # shellcheck disable=SC2086
  $pg_dump_cmd > "$tmp/mell.dump"
  [ -s "$tmp/mell.dump" ] || { echo "empty database dump" >&2; exit 1; }
  # shellcheck disable=SC2086
  restic backup --host mell --tag mell "$tmp" ${MELL_BACKUP_PATHS:-}
  restic forget --host mell --tag mell --keep-daily 7 --keep-weekly 4 --keep-monthly 3 --prune
}

check() { restic check; }

# Fails when the newest snapshot is older than the limit (health alert, observability.md).
age() {
  local latest now ts
  latest="$(restic snapshots --host mell --tag mell --latest 1 --json | grep -o '"time":"[^"]*"' | head -n1 | cut -d'"' -f4)"
  [ -n "$latest" ] || { echo "no snapshot" >&2; exit 1; }
  ts="$(date -d "$latest" +%s)"
  now="$(date +%s)"
  if [ $(( (now - ts) / 3600 )) -ge "$max_age_hours" ]; then
    echo "newest snapshot is older than ${max_age_hours} h" >&2
    exit 1
  fi
}

case "${1:-}" in
  backup) backup ;;
  check) check ;;
  age) age ;;
  *) echo "usage: $0 backup|check|age" >&2; exit 2 ;;
esac
