# Host Setup and Backup Job

Runbook for the single Linux host (ADR 0013). It covers the backup job from [data-lifecycle.md](data-lifecycle.md) section 3; more host steps are added as phases need them.

## 0. First-time setup

Until the Kubuntu host exists, the same steps run under WSL 2: [wsl-interim.md](wsl-interim.md).

On the host, from the checkout:

```bash
scripts/host/setup.sh --dry-run                          # shows every step, changes nothing
scripts/host/setup.sh --backup-repo /mnt/backup/mell     # installs, starts, migrates, schedules backups
scripts/host/check.sh --report docs/benchmarks/host-check-$(date +%F).md
```

`setup.sh` is re-runnable: each step checks first. It installs packages from the Ubuntu archive only, starts PostgreSQL and Ollama from the pinned images (with `infrastructure/docker-compose.gpu.yml` when Docker has the NVIDIA runtime), pulls the models, builds, migrates, writes `~/.config/mell/mell.env` (mode 0600) and installs the backup timers. Steps that need a third-party repository (NVIDIA container toolkit, Node.js 24 if the archive is older) are printed as manual steps, and the script exits 3 until they are done.

`check.sh` is read-only and exits 1 on any failure. It checks OS and session, GPU, disk encryption, both containers, loopback-only ports (SEC-08, SEC-09), models, schema, a secret-store round trip (the quick form of spike S5), the timers and the backup age. Its report is the evidence for the phase 2 gate review.

### Spikes S1 and S2 (live model)

```bash
pnpm --filter @mell/eval eval:live "$PWD/eval/tools/cases.jsonl" --model qwen3:8b --tools "$PWD/eval/tools/tools.json" --out "$PWD/docs/benchmarks"
pnpm --filter @mell/eval eval:live "$PWD/eval/chat-tr/cases.jsonl" --model qwen3:8b --out "$PWD/docs/benchmarks"
```

The runner talks only to a loopback Ollama. It records the answers next to the cases (`recorded-<model>.jsonl`) and reports tool choice, valid calls and TTFT P50/P95 against the S1 and S2 targets. The sets are seeds; grow them to the sizes in [evaluation.md](../testing/evaluation.md) before the numbers decide the model.

### Spike S2 quality (judge)

The Turkish chat answers are graded with [eval/chat-tr/rubric.md](../../eval/chat-tr/rubric.md) by a judge from another provider (evaluation.md 4: never the provider being graded). Any OpenAI-compatible endpoint works; the key comes from the environment only:

```bash
export MELL_JUDGE_API_KEY=...   # set in the shell, never committed
pnpm --filter @mell/eval eval:judge "$PWD/eval/chat-tr/cases.jsonl" "$PWD/eval/chat-tr/recorded-qwen3_8b-nothink.jsonl" --judge-url https://<provider>/v1 --judge-model <model> --out "$PWD/docs/benchmarks"
```

The prompts and answers are synthetic and go to the judge's provider. A loopback or plain-http judge URL is refused.

### Persona consistency (ADR 0028)

```bash
pnpm --filter @mell/eval eval:live "$PWD/eval/persona/cases.jsonl" --model qwen3:8b --think off --system-file "$PWD/eval/persona/system.txt" --out "$PWD/docs/benchmarks"
pnpm --filter @mell/eval eval:judge "$PWD/eval/persona/cases.jsonl" "$PWD/eval/persona/recorded-qwen3_8b-nothink.jsonl" --judge-url https://<provider>/v1 --judge-model <model> --out "$PWD/docs/benchmarks"
```

`system.txt` is the persona layer Mell sends with the default persona; a backend test keeps it identical. Pass: at least 90% acceptable and no hard failure ([rubric](../../eval/persona/rubric.md)).

### Spike S10 (Turkish speech)

A venv with `faster-whisper`, `piper-tts` and the NVIDIA cuBLAS and cuDNN wheels (`pip install faster-whisper piper-tts nvidia-cublas-cu12 nvidia-cudnn-cu12`), the voice from `python -m piper.download_voices tr_TR-dfki-medium`, and the cuBLAS and cuDNN library folders of the venv on `LD_LIBRARY_PATH`. Then:

```bash
python scripts/voice/s10_spike.py --prompts eval/voice-tr/prompts.jsonl --voice <voices>/tr_TR-dfki-medium.onnx --vocab eval/voice-tr/vocabulary.txt [--recordings <folder>]
```

Recordings: open `scripts/voice/recorder.html` in a browser, choose `eval/voice-tr/prompts.jsonl` and read the 50 sentences; each one is saved as `voice-NNNN.wav`. Results: [spike-s10.md](../benchmarks/spike-s10.md).

### Desktop window (Tauri shell)

The shell (`apps/ui/src-tauri`, ADR 0030) starts the backend, signs in by itself and shows Mell in its own window, with a tray icon and Ctrl+Alt+M to bring it forward. Closing the window keeps Mell in the tray; **Quit Mell** in the tray menu stops it and the backend. Build the UI and backend first.

```bash
pnpm --filter @mell/backend build && pnpm --filter @mell/ui build
cd apps/ui/src-tauri && cargo build --release
set -a; . ~/.config/mell/mell.env; set +a
MELL_BACKEND_ENTRY=$PWD/../../backend/dist/main.js MELL_UI_DIR=$PWD/../build ./target/release/mell-desktop
```

Building needs Rust (rustup) and `build-essential pkg-config libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev`. On NVIDIA the shell sets `__NV_DISABLE_EXPLICIT_SYNC=1`; set `WEBKIT_DISABLE_DMABUF_RENDERER=1` only if the window stays blank (spike S6). Packages (AppImage, `.deb`) come with P3-10.

### Voice service (voice loop v0)

`apps/voice/server.py` runs in the S10 venv, on 127.0.0.1 only, and answers only with the token from `MELL_VOICE_TOKEN_FILE` (mode 0600, at least 32 characters, e.g. `openssl rand -hex 32`). The backend gets the same file as `MELL_VOICE_TOKEN_FILE` and the URL as `MELL_VOICE_URL` (default `http://127.0.0.1:7701`); without the token file, voice is off.

```bash
MELL_VOICE_TOKEN_FILE=~/.config/mell/voice-token python apps/voice/server.py
```

### Spike S4 (embeddings)

```bash
MELL_DATABASE_URL=postgres://... pnpm --filter @mell/eval eval:retrieval "$PWD/eval/retrieval" --models "bge-m3" --out "$PWD/docs/benchmarks"
```

## 1. Backup

| Item | Value |
| --- | --- |
| Script | `scripts/backup/mell-backup.sh` with `backup`, `check`, `age` and `restore-test` |
| Units | `infrastructure/systemd/mell-backup.{service,timer}` (daily 03:30), `mell-backup-check.{service,timer}` (Sundays 05:00), `mell-restore-test.{service,timer}` (1st of the month 06:00) |
| Retention | 7 daily, 4 weekly, 3 monthly (`restic forget --prune`) |
| Alert | `age` exits non-zero when the newest snapshot is older than 36 hours |

### Install

1. Install `restic` and Docker; run `docker compose -f infrastructure/docker-compose.yml up -d`.
2. Create the repository on the second disk or external drive: `restic init -r /mnt/backup/mell --password-file ~/.config/mell/restic-password`. The password file is mode 0600; keep an offline paper copy.
3. Create `~/.config/mell/backup.env` (mode 0600) with `MELL_BACKUP_REPO=/mnt/backup/mell` and `MELL_RESTIC_PASSWORD_FILE=/home/<user>/.config/mell/restic-password` (an absolute path; `%h` is not expanded in env files). Optional: `MELL_PG_DUMP`, `MELL_BACKUP_PATHS` (configuration and pinned tool definitions, no secrets).
4. Copy the units to `~/.config/systemd/user/`, then `systemctl --user daemon-reload` and `systemctl --user enable --now mell-backup.timer mell-backup-check.timer mell-restore-test.timer`.

### Verify

```bash
systemctl --user start mell-backup.service   # creates a snapshot
restic -r /mnt/backup/mell --password-file ~/.config/mell/restic-password snapshots
systemctl --user start mell-backup-check.service   # restic check, must report no errors
```

### Rollback

`systemctl --user disable --now mell-backup.timer mell-backup-check.timer`. The repository is left untouched.

### Restore test

`restore-test` takes the newest snapshot, restores its dump into a scratch database, checks the schema version, compares exact row counts with the counts saved at backup time, runs a Turkish full-text query, then removes the scratch database. By default the scratch database is a throwaway container published on `127.0.0.1` with a random port; `MELL_RESTORE_SCRATCH=database` uses a scratch database on an existing server instead.

### Status

Run against restic 0.18 and PostgreSQL 18:

- snapshot created, `restic check` clean, a failing dump and a missing password file exit non-zero;
- retention groups snapshots by host and tag (grouping by path, restic's default, never pruned because the staging directory differs every run);
- `restore-test` in database mode: schema version and 16 table counts match; a count mismatch exits non-zero; no scratch database is left behind;
- SEC-21: the repository holds no plaintext, and a database restored from a backup taken after a deletion does not contain the deleted entry.

Not yet run: the container mode of `restore-test` and the systemd units on the Kubuntu host.
