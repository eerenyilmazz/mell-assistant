#!/usr/bin/env bash
# Mell backup (docs/operations/data-lifecycle.md 3 and 4). Subcommands: backup | check | age | restore-test
# Needs: restic, and a PostgreSQL reachable by the commands below.
# Env: MELL_BACKUP_REPO, MELL_RESTIC_PASSWORD_FILE (path; the password never goes in argv or env),
#      MELL_PG_DUMP (default: docker exec -i mell-postgres pg_dump -Fc -U mell mell),
#      MELL_PG_PSQL (default: docker exec -i mell-postgres psql -U mell -d mell -v ON_ERROR_STOP=1 -tA),
#      MELL_BACKUP_PATHS (extra config paths, space separated, no secrets),
#      MELL_RESTORE_SCRATCH: docker (default: throwaway container on 127.0.0.1) or database
#        (a scratch database on the server reached by MELL_RESTORE_ADMIN_PSQL / MELL_RESTORE_PG_RESTORE).
set -euo pipefail
umask 077

: "${MELL_BACKUP_REPO:?set MELL_BACKUP_REPO}"
: "${MELL_RESTIC_PASSWORD_FILE:?set MELL_RESTIC_PASSWORD_FILE}"
[ -r "$MELL_RESTIC_PASSWORD_FILE" ] || { echo "password file not readable" >&2; exit 1; }
export RESTIC_REPOSITORY="$MELL_BACKUP_REPO"
export RESTIC_PASSWORD_FILE="$MELL_RESTIC_PASSWORD_FILE"
pg_dump_cmd="${MELL_PG_DUMP:-docker exec -i mell-postgres pg_dump -Fc -U mell mell}"
psql_cmd="${MELL_PG_PSQL:-docker exec -i mell-postgres psql -U mell -d mell -v ON_ERROR_STOP=1 -tA}"
max_age_hours="${MELL_BACKUP_MAX_AGE_HOURS:-36}"
restore_image="${MELL_RESTORE_IMAGE:-pgvector/pgvector:pg18}"

# Builds one query returning "table|count" for every application table.
counts_sql() {
  cat <<'SQL'
SELECT 'SELECT ' || string_agg(format('%L || ''|'' || (SELECT count(*) FROM %I)', table_name, table_name), ' UNION ALL SELECT ' ORDER BY table_name)
  FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations';
SQL
}
# Exact row counts, sorted. $1: a psql command that reads SQL on stdin.
row_counts() {
  local query
  # shellcheck disable=SC2086
  query="$(counts_sql | $1)"
  # shellcheck disable=SC2086
  echo "$query;" | $1 | sort
}

backup() {
  local tmp
  tmp="$(mktemp -d)"
  trap "rm -rf '$tmp'" EXIT
  # shellcheck disable=SC2086
  $pg_dump_cmd > "$tmp/mell.dump"
  [ -s "$tmp/mell.dump" ] || { echo "empty database dump" >&2; exit 1; }
  # Counts at dump time, so the restore test compares against the same moment.
  row_counts "$psql_cmd" > "$tmp/counts.txt"
  # shellcheck disable=SC2086
  restic backup --host mell --tag mell "$tmp" ${MELL_BACKUP_PATHS:-}
  # Group by host and tag: the staging directory differs every run, and grouping by path
  # (restic's default) would put each snapshot in its own group and never prune anything.
  restic forget --host mell --tag mell --group-by host,tags \
    --keep-daily 7 --keep-weekly 4 --keep-monthly 3 --prune
}

check() { restic check; }

# Field of the newest snapshot. restic lists snapshots oldest first, so the last match is newest;
# no --latest/--group-by here, whose nested output would mix groups.
newest() { # $1: time | id | path
  local pattern
  case "$1" in
    time) pattern='"time":"[^"]*"' ;;
    id) pattern='"id":"[0-9a-f]\{64\}"' ;;
    path) pattern='"paths":\["[^"]*"' ;;
  esac
  restic snapshots --host mell --tag mell --json | grep -o "$pattern" | tail -n1 | cut -d'"' -f4
}

# Fails when the newest snapshot is older than the limit (health alert, observability.md).
age() {
  local latest now ts
  latest="$(newest time)"
  [ -n "$latest" ] || { echo "no snapshot" >&2; exit 1; }
  ts="$(date -d "$latest" +%s)"
  now="$(date +%s)"
  if [ $(( (now - ts) / 3600 )) -ge "$max_age_hours" ]; then
    echo "newest snapshot is older than ${max_age_hours} h" >&2
    exit 1
  fi
}

# Monthly restore test (data-lifecycle.md 4): restore the newest dump into a scratch database,
# check the schema version, compare row counts with the backup, run a retrieval query, destroy it.
restore_test() {
  local tmp snap_id snap_path scratch_psql cid db port version
  tmp="$(mktemp -d)"
  snap_id="$(newest id)"
  snap_path="$(newest path)"
  [ -n "$snap_id" ] && [ -n "$snap_path" ] || { echo "no snapshot" >&2; exit 1; }
  restic dump "$snap_id" "$snap_path/mell.dump" > "$tmp/mell.dump"
  restic dump "$snap_id" "$snap_path/counts.txt" > "$tmp/counts.txt"

  if [ "${MELL_RESTORE_SCRATCH:-docker}" = docker ]; then
    # Loopback only, random port, removed afterwards.
    cid="$(docker run -d --rm -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1::5432 "$restore_image")"
    trap "docker rm -f '$cid' >/dev/null 2>&1; rm -rf '$tmp'" EXIT
    port="$(docker port "$cid" 5432/tcp | head -n1)"
    case "$port" in 127.0.0.1:*) ;; *) echo "scratch database not on loopback: $port" >&2; exit 1 ;; esac
    for _ in $(seq 1 60); do docker exec "$cid" pg_isready -U postgres -q && break; sleep 1; done
    docker exec -i "$cid" pg_restore -U postgres -d postgres --no-owner --exit-on-error < "$tmp/mell.dump"
    scratch_psql="docker exec -i $cid psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tA"
  else
    : "${MELL_RESTORE_ADMIN_PSQL:?set MELL_RESTORE_ADMIN_PSQL for database mode}"
    : "${MELL_RESTORE_PG_RESTORE:?set MELL_RESTORE_PG_RESTORE for database mode}"
    db="mell_restore_$(date +%s)"
    echo "CREATE DATABASE $db;" | $MELL_RESTORE_ADMIN_PSQL >/dev/null
    trap "echo 'DROP DATABASE IF EXISTS $db;' | $MELL_RESTORE_ADMIN_PSQL >/dev/null; rm -rf '$tmp'" EXIT
    # shellcheck disable=SC2086
    $MELL_RESTORE_PG_RESTORE -d "$db" --no-owner --exit-on-error < "$tmp/mell.dump"
    scratch_psql="$MELL_RESTORE_ADMIN_PSQL -d $db"
  fi

  # shellcheck disable=SC2086
  version="$(echo "SELECT max(version) FROM schema_migrations;" | $scratch_psql)"
  [ -n "$version" ] || { echo "restore test: no schema version" >&2; exit 1; }
  if ! diff <(row_counts "$scratch_psql") "$tmp/counts.txt" >&2; then
    echo "restore test: row counts differ from the backup" >&2
    exit 1
  fi
  # shellcheck disable=SC2086
  echo "SELECT count(*) FROM memory_entries WHERE content_tsv @@ websearch_to_tsquery('turkish', 'mell');" \
    | $scratch_psql >/dev/null
  echo "restore test ok: schema $version, $(wc -l < "$tmp/counts.txt") tables match"
}

case "${1:-}" in
  backup) backup ;;
  check) check ;;
  age) age ;;
  restore-test) restore_test ;;
  *) echo "usage: $0 backup|check|age|restore-test" >&2; exit 2 ;;
esac
