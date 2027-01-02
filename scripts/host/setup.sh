#!/usr/bin/env bash
# One-time, re-runnable setup of the Mell host (Kubuntu 26.04, ADR 0013 and 0020).
# Usage: scripts/host/setup.sh [--dry-run] [--backup-repo /mnt/backup/mell] [--models "qwen3:8b bge-m3"]
# Every step checks first and changes nothing that is already in place.
# Nothing is piped from the internet into a shell: packages come from the Ubuntu archive and the
# images pinned in infrastructure/docker-compose.yml. Steps that need a third-party repository
# (NVIDIA container toolkit, a newer Node.js) are printed as instructions, not run.
set -euo pipefail
umask 077

DRY_RUN=0
BACKUP_REPO=''
MODELS='qwen3:8b bge-m3'
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --backup-repo) BACKUP_REPO="${2:?--backup-repo needs a path}"; shift ;;
    --models) MODELS="${2:?--models needs a list}"; shift ;;
    -h | --help) sed -n '2,7p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CONF="$HOME/.config/mell"
COMPOSE=(docker compose -f "$ROOT/infrastructure/docker-compose.yml")
TODO=()

step() { printf '\n== %s\n' "$*"; }
note() { printf '   %s\n' "$*"; }
todo() { TODO+=("$*"); note "MANUAL: $*"; }
run() {
  if [ "$DRY_RUN" = 1 ]; then note "would run: $*"; else "$@"; fi
}
have() { command -v "$1" >/dev/null 2>&1; }

step 'Preflight'
if [ "$(uname -s)" != Linux ]; then
  echo 'This script sets up the Linux host; run it on Kubuntu.' >&2
  [ "$DRY_RUN" = 1 ] || exit 1
fi
if [ "$(id -u)" = 0 ]; then
  echo 'Run as your normal user; the script calls sudo where needed.' >&2
  exit 1
fi
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  note "OS: ${PRETTY_NAME:-unknown}"
  [ "${VERSION_ID:-}" = 26.04 ] || note 'WARNING: tested target is Kubuntu 26.04 LTS (ADR 0020).'
fi

# Interim host (docs/operations/wsl-interim.md): WSL 2 with Docker Desktop provides Docker and the
# GPU from Windows; installing docker.io inside the distribution would compete with it.
WSL=0
grep -qi microsoft /proc/version 2>/dev/null && WSL=1
DOCKER_DESKTOP=0
[ "$(docker info --format '{{.OperatingSystem}}' 2>/dev/null)" = 'Docker Desktop' ] && DOCKER_DESKTOP=1
[ "$WSL" = 1 ] && note "WSL 2 interim host$([ "$DOCKER_DESKTOP" = 1 ] && echo ', Docker from Docker Desktop')"

step 'Packages from the Ubuntu archive'
PKGS=(ca-certificates curl git jq iproute2 openssl restic libsecret-tools postgresql-client)
[ "$DOCKER_DESKTOP" = 1 ] || PKGS+=(docker.io docker-compose-v2)
if [ "$WSL" = 1 ] && [ "$DOCKER_DESKTOP" = 0 ]; then
  todo 'start Docker Desktop with WSL integration for this distribution, then re-run'
fi
MISSING=()
for p in "${PKGS[@]}"; do
  dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q 'install ok installed' || MISSING+=("$p")
done
if [ ${#MISSING[@]} -gt 0 ]; then
  run sudo apt-get update
  run sudo apt-get install -y "${MISSING[@]}"
else
  note 'all present'
fi
if [ "$DOCKER_DESKTOP" = 0 ] && ! id -nG | tr ' ' '\n' | grep -qx docker; then
  run sudo usermod -aG docker "$(id -un)"
  todo 'log out and in again (docker group), then re-run this script'
fi

step 'Node.js 24 and pnpm'
NODE_MAJOR=0
have node && NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 24 ]; then
  todo 'install Node.js 24 LTS (the archive version is older): https://nodejs.org/en/download, then re-run'
else
  note "node $(node -v)"
  # Under WSL the Windows pnpm (/mnt/...) can be first on PATH; it would install Windows packages.
  case "$(command -v pnpm 2>/dev/null)" in
    '' | /mnt/*) run corepack enable pnpm ;;
    *) note "pnpm $(pnpm -v)" ;;
  esac
fi

step 'GPU'
if have nvidia-smi; then
  note "$(nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader 2>/dev/null || echo 'nvidia-smi failed')"
  if [ "$DOCKER_DESKTOP" = 1 ] || docker info 2>/dev/null | grep -q 'Runtimes:.*nvidia'; then
    # Docker Desktop passes the GPU through to containers itself (WSL 2 GPU support).
    GPU=1
  else
    GPU=0
    todo 'install nvidia-container-toolkit (https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html), run "sudo nvidia-ctk runtime configure --runtime=docker && sudo systemctl restart docker", then re-run; until then Ollama runs on the CPU'
  fi
else
  GPU=0
  note 'no NVIDIA driver found; Ollama runs on the CPU'
fi

step 'Database password (infrastructure/secrets/postgres_password, not committed)'
PW_FILE="$ROOT/infrastructure/secrets/postgres_password"
if [ -s "$PW_FILE" ]; then
  note 'present'
else
  run mkdir -p "$(dirname "$PW_FILE")"
  if [ "$DRY_RUN" = 1 ]; then note "would create $PW_FILE"; else openssl rand -hex 24 >"$PW_FILE"; chmod 600 "$PW_FILE"; fi
fi

step 'Services: PostgreSQL and Ollama on 127.0.0.1'
if [ "$GPU" = 1 ]; then COMPOSE+=(-f "$ROOT/infrastructure/docker-compose.gpu.yml"); fi
if [ ${#TODO[@]} -gt 0 ] && [ "$DRY_RUN" = 0 ] && ! docker info >/dev/null 2>&1; then
  echo 'Docker is not usable yet; finish the MANUAL steps above and re-run.' >&2
  exit 1
fi
run "${COMPOSE[@]}" up -d --wait

step 'Models'
for m in $MODELS; do
  if [ "$DRY_RUN" = 0 ] && "${COMPOSE[@]}" exec -T ollama ollama list | awk 'NR>1 {print $1}' | grep -qx "$m"; then
    note "$m present"
  else
    run "${COMPOSE[@]}" exec -T ollama ollama pull "$m"
  fi
done

step 'Build and migrate'
DB_URL="postgres://mell:$( [ -s "$PW_FILE" ] && cat "$PW_FILE" || echo PASSWORD)@127.0.0.1:5432/mell"
if [ "$NODE_MAJOR" -ge 24 ]; then
  run pnpm -C "$ROOT" install --frozen-lockfile
  run pnpm -C "$ROOT" -r --if-present run build
  if [ "$DRY_RUN" = 1 ]; then
    note 'would run: pnpm --filter @mell/backend migrate up'
  else
    MELL_DATABASE_URL="$DB_URL" pnpm -C "$ROOT" --filter @mell/backend migrate up
  fi
fi

step "Runtime environment ($CONF/mell.env, mode 0600)"
ENV_FILE="$CONF/mell.env"
if [ -s "$ENV_FILE" ]; then
  note 'present; left unchanged'
elif [ "$DRY_RUN" = 1 ]; then
  note "would write $ENV_FILE"
else
  mkdir -p "$CONF"
  {
    echo "MELL_DATABASE_URL=$DB_URL"
    echo 'MELL_OLLAMA_URL=http://127.0.0.1:11434'
    echo 'MELL_EMBED_MODEL=bge-m3'
    # P4-10: proposes memory candidates for review; off turns it off.
    echo 'MELL_MEMORY_MODEL=qwen3:8b'
    echo "MELL_DEVICE_MCP=$ROOT/apps/device-mcp/dist/main.js"
    # A path list (":"), as the device server splits it with path.delimiter.
    echo "MELL_FS_ROOTS=$HOME/Downloads:$HOME/Documents:$HOME/Desktop"
    # ADR 0019: the work profile has its own folders, outside the ones above; empty reads nothing.
    echo 'MELL_FS_ROOTS_WORK='
    # ADR 0015: Mell's own browser. Sites are comma separated; an empty list opens nothing.
    # Chromium: pnpm --filter @mell/mcp-browser exec playwright-core install chromium
    echo "MELL_BROWSER_MCP=$ROOT/apps/mcp-browser/dist/main.js"
    echo 'MELL_BROWSER_SITES='
    echo 'MELL_BROWSER_SITES_WORK='
  } >"$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

step 'Backups (restic, systemd user timers)'
if [ -z "$BACKUP_REPO" ]; then
  todo 'backups not set up: re-run with --backup-repo /path/on/second/disk'
else
  PASS_FILE="$CONF/restic-password"
  if [ ! -s "$PASS_FILE" ]; then
    if [ "$DRY_RUN" = 1 ]; then note "would create $PASS_FILE"; else mkdir -p "$CONF"; openssl rand -base64 32 >"$PASS_FILE"; chmod 600 "$PASS_FILE"; fi
    todo "write the restic password from $PASS_FILE on paper and store it offline"
  fi
  if [ "$DRY_RUN" = 0 ] && ! restic -r "$BACKUP_REPO" --password-file "$PASS_FILE" cat config >/dev/null 2>&1; then
    run restic init -r "$BACKUP_REPO" --password-file "$PASS_FILE"
  fi
  if [ "$DRY_RUN" = 1 ]; then
    note "would write $CONF/backup.env"
  else
    {
      echo "MELL_BACKUP_REPO=$BACKUP_REPO"
      echo "MELL_RESTIC_PASSWORD_FILE=$PASS_FILE"
    } >"$CONF/backup.env"
    chmod 600 "$CONF/backup.env"
  fi
  UNITS="$HOME/.config/systemd/user"
  run mkdir -p "$UNITS"
  for u in "$ROOT"/infrastructure/systemd/mell-*.service "$ROOT"/infrastructure/systemd/mell-*.timer; do
    # The units name the checkout as %h/mell; point them at this checkout.
    if [ "$DRY_RUN" = 1 ]; then note "would install $(basename "$u")"; else sed "s#%h/mell#$ROOT#g" "$u" >"$UNITS/$(basename "$u")"; fi
  done
  run systemctl --user daemon-reload
  run systemctl --user enable --now mell-backup.timer mell-backup-check.timer mell-restore-test.timer
  # An update takes this snapshot first (ADR 0027); without the line every update is refused.
  if [ "$DRY_RUN" = 1 ]; then
    note "would add MELL_BACKUP_SCRIPT to $ENV_FILE"
  elif [ -f "$ENV_FILE" ] && ! grep -q '^MELL_BACKUP_SCRIPT=' "$ENV_FILE"; then
    echo "MELL_BACKUP_SCRIPT=$ROOT/scripts/backup/mell-backup.sh" >>"$ENV_FILE"
  fi
fi

step 'Check'
run "$ROOT/scripts/host/check.sh" || note 'some checks failed; see the table above'

if [ ${#TODO[@]} -gt 0 ]; then
  printf '\nManual steps left:\n'
  for t in "${TODO[@]}"; do printf ' - %s\n' "$t"; done
  exit 3
fi
printf '\nHost ready. Start the backend: set -a; . %s; set +a; pnpm --filter @mell/backend start\n' "$ENV_FILE"
