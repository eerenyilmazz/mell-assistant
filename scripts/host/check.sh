#!/usr/bin/env bash
# Read-only check of the Mell host. Prints a Markdown report; exits 1 if any check fails.
# Usage: scripts/host/check.sh [--report docs/benchmarks/host-check-YYYY-MM-DD.md]
# Covers SEC-08/SEC-09 (loopback only), services, models, the secret store (spike S5, quick form),
# backups and timers. It changes nothing.
set -uo pipefail

REPORT=''
[ "${1:-}" = --report ] && REPORT="${2:?--report needs a path}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MODELS="${MELL_MODELS:-qwen3:8b bge-m3}"
FAILED=0
OUT=''

line() { OUT+="$1"$'\n'; }
check() { # check <name> <command...>: PASS when the command succeeds
  local name="$1"; shift
  local detail
  if detail="$("$@" 2>&1)"; then
    line "| PASS | $name | ${detail//$'\n'/ } |"
  else
    FAILED=1
    line "| FAIL | $name | ${detail//$'\n'/ } |"
  fi
}

os() { . /etc/os-release && echo "$PRETTY_NAME, kernel $(uname -r)" && [ "$VERSION_ID" = 26.04 ]; }
session() { echo "${XDG_SESSION_TYPE:-unknown} / ${XDG_CURRENT_DESKTOP:-unknown}"; [ "${XDG_SESSION_TYPE:-}" = wayland ]; }
gpu() { nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader; }
disk_encrypted() { lsblk -o TYPE | grep -qx crypt && echo 'LUKS volume present'; }
container_up() { docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$1" | grep '^running'; }
loopback_only() {
  # SEC-08/09: Mell ports (PostgreSQL, Ollama, backend, UI) listen on loopback only.
  local bad
  bad="$(ss -ltnH | awk '{print $4}' | grep -E ':(5432|11434|3000|5173)$' | grep -vE '^(127\.0\.0\.1|\[::1\]):' || true)"
  if [ -n "$bad" ]; then echo "non-loopback: $bad"; return 1; fi
  echo 'all Mell ports on 127.0.0.1 / ::1'
}
ollama_models() {
  local have missing=''
  have="$(curl -fsS --max-time 5 http://127.0.0.1:11434/api/tags | jq -r '.models[].name')" || return 1
  for m in $MODELS; do grep -qx "$m\(:latest\)\?" <<<"$have" || missing+=" $m"; done
  [ -z "$missing" ] && echo "models: $MODELS" || { echo "missing:$missing"; return 1; }
}
ollama_gpu() { docker exec mell-ollama nvidia-smi --query-gpu=name --format=csv,noheader; }
db_schema() {
  docker exec mell-postgres psql -U mell -d mell -tAc 'SELECT max(version) FROM schema_migrations'
}
secret_store() {
  # Spike S5, quick form: a canary round trip within 2 s. The full spike (cold boot, locked
  # wallet, ksecretd restart, 24 h idle) is in docs/testing/spikes.md.
  local key="mell-check-$$"
  printf 'canary' | timeout 2 secret-tool store --label='Mell check' mell "$key" || { echo 'store failed or timed out'; return 1; }
  [ "$(timeout 2 secret-tool lookup mell "$key")" = canary ] || { echo 'lookup mismatch'; return 1; }
  timeout 2 secret-tool clear mell "$key"
  echo 'store, lookup and clear within 2 s each'
}
timers() {
  local t out=''
  for t in mell-backup.timer mell-backup-check.timer mell-restore-test.timer; do
    systemctl --user is-enabled --quiet "$t" || { echo "$t not enabled"; return 1; }
    out+="$t "
  done
  echo "enabled: $out"
}
backup_age() {
  [ -s "$HOME/.config/mell/backup.env" ] || { echo 'no backup.env'; return 1; }
  set -a; . "$HOME/.config/mell/backup.env"; set +a
  "$ROOT/scripts/backup/mell-backup.sh" age
}

line "# Host check $(date -u +%Y-%m-%dT%H:%MZ)"
line ''
line "Commit $(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
line ''
line '| Result | Check | Detail |'
line '| --- | --- | --- |'
check 'OS is Kubuntu 26.04 (ADR 0020)' os
check 'Plasma on Wayland' session
check 'NVIDIA driver' gpu
check 'Full-disk encryption' disk_encrypted
check 'PostgreSQL container' container_up mell-postgres
check 'Ollama container' container_up mell-ollama
check 'Loopback only (SEC-08, SEC-09)' loopback_only
check 'Models pulled' ollama_models
check 'Ollama sees the GPU' ollama_gpu
check 'Database schema' db_schema
check 'Secret store (S5 quick)' secret_store
check 'Backup timers' timers
check 'Newest backup younger than 36 h' backup_age

printf '%s' "$OUT"
if [ -n "$REPORT" ]; then
  mkdir -p "$(dirname "$REPORT")"
  printf '%s' "$OUT" >"$REPORT"
  echo "report written to $REPORT"
fi
exit "$FAILED"
