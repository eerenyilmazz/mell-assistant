# Host check 2026-12-31T16:24Z (WSL, preliminary)

Interim host: Ubuntu 26.04 under WSL 2 with Docker Desktop on the development PC ([wsl-interim.md](../operations/wsl-interim.md)). The OS row checks the release only; this is Ubuntu, not Kubuntu.

Run by hand the same day, from a login shell:

- `mell-backup.sh backup`: snapshot created; `check`: no errors; `age`: under 36 hours.
- `mell-backup.sh restore-test` in container mode: schema `0008_spend_cap`, row counts of all 17 tables match.

The timers row only says the timers are enabled: under WSL a systemd service cannot reach Docker Desktop, so scheduled backups are checked on Kubuntu ([wsl-interim.md](../operations/wsl-interim.md), Known differences).

Expected failures under WSL: Plasma on Wayland and full-disk encryption (Kubuntu only), and the secret store (no Secret Service yet; gnome-keyring is the WSL route).

Commit 07ce94c

| Result | Check | Detail |
| --- | --- | --- |
| PASS | OS is Kubuntu 26.04 (ADR 0020) | Ubuntu 26.04.1 LTS, kernel 6.18.33.2-microsoft-standard-WSL2 |
| FAIL | Plasma on Wayland | unknown / unknown |
| PASS | NVIDIA driver | NVIDIA GeForce RTX 4070, 621.47, 12282 MiB |
| FAIL | Full-disk encryption |  |
| PASS | PostgreSQL container | running healthy |
| PASS | Ollama container | running  |
| PASS | Loopback only (SEC-08, SEC-09) | all Mell ports on 127.0.0.1 / ::1 |
| PASS | Models pulled | models: qwen3:8b bge-m3 |
| PASS | Ollama sees the GPU | NVIDIA GeForce RTX 4070 |
| PASS | Database schema | 0008_spend_cap |
| FAIL | Secret store (S5 quick) | secret-tool: The name org.freedesktop.secrets was not provided by any .service files store failed or timed out |
| PASS | Backup timers | enabled: mell-backup.timer mell-backup-check.timer mell-restore-test.timer  |
| PASS | Newest backup younger than 36 h |  |
