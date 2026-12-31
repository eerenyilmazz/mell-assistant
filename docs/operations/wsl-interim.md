# Interim Host: WSL 2 on the Development PC

Until the Kubuntu host exists (an external NVMe SSD with Kubuntu 26.04, booted on the same PC), Mell runs and is checked under WSL 2 on the Windows development PC. This is an interim step. It does not replace the host from [ADR 0020](../adr/0020-kubuntu-lts-plasma-wayland.md), and it does not pass the phase 2 gate on its own.

## Setup

| Item | Value |
| --- | --- |
| Distribution | Ubuntu 26.04 LTS under WSL 2, `systemd=true` in `/etc/wsl.conf` |
| Docker | Docker Desktop with WSL integration turned on for this distribution; `setup.sh` detects it and installs no Docker packages |
| GPU | RTX 4070 through Docker Desktop's WSL 2 GPU support; no container toolkit inside the distribution |
| Checkout | A clone inside the distribution (`~/mell`), not the Windows checkout under `/mnt/c`: the Windows `node_modules` and `pnpm` must not be mixed with Linux ones |
| Secret store | gnome-keyring (Secret Service) in place of KWallet, the fallback path of ADR 0026 |

Steps:

1. In Docker Desktop: Settings → Resources → WSL integration → turn on `Ubuntu`.
2. In Ubuntu: `git clone https://github.com/eerenyilmazz/mell-assistant.git ~/mell && cd ~/mell`.
3. `scripts/host/setup.sh --dry-run`, then `scripts/host/setup.sh --backup-repo <path>`. Package installation asks for the sudo password in the terminal.
4. `scripts/host/check.sh --report docs/benchmarks/host-check-wsl-<date>.md`.

## What WSL can and cannot show

| Check | Under WSL 2 | Still needed on Kubuntu |
| --- | --- | --- |
| `setup.sh` end to end, migrations, backend start | Yes | Repeat once |
| Backups: restic, timers, `restic check`, restore test in container mode | Yes (systemd user timers) | Repeat once |
| Loopback-only ports (SEC-08, SEC-09) | Partly: inside the distribution; Docker Desktop publishes on the Windows side | Yes |
| Live models: S1, S2, S4, persona set | Yes, same GPU | Repeat for the record |
| Secret store (S5) | gnome-keyring only | KWallet with PAM unlock, cold boot, locked wallet |
| Plasma on Wayland, window and media control (S6, S9), Tauri on NVIDIA | No | Yes |
| Full-disk encryption, boot and update behaviour | No (Windows decides) | Yes |

In the phase 2 gate review, a result from WSL is marked **WSL** and counts as preliminary. The gate passes only after the Kubuntu column is done.

## Known differences

- Memory is shared with Windows, Docker Desktop and Ollama. A long live run can be stopped by memory pressure; run the sets one at a time.
- Containers started by hand from Windows share the Docker daemon. Remove an old `mell-ollama` container before `docker compose up`; the `mell_ollama` volume and its models are kept.
