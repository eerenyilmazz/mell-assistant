# 0020. Kubuntu 26.04 LTS with Plasma on Wayland

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

ADR 0013 moved Mell to one Linux host and left the distribution and desktop session open (OD-8). The owner asked for the most compatible and best-performing choice. The host has an NVIDIA RTX 4070 Ti. Mell needs:

- CUDA for Ollama
- Docker
- WebKitGTK for Tauri
- desktop control: open apps, media, volume and window switching

Checked 2026-11:

- Ubuntu 26.04 LTS ships Linux 7.0 with the NVIDIA driver defaulting to the 595 series, and CUDA in the archive.
- Its GNOME session is Wayland-only, and GNOME exposes window management only through Shell extensions.
- KDE Plasma lets tools manage windows on Wayland through KWin scripting over D-Bus (for example `kdotool`).
- Kubuntu 26.04 LTS is on the same Ubuntu base with Plasma 6.6; Wayland is its only officially supported session, and it has three years of standard support.
- On NVIDIA, Tauri's WebKitGTK can show a blank window or crash on Wayland. The documented workarounds are `__NV_DISABLE_EXPLICIT_SYNC=1` and, if needed, `WEBKIT_DISABLE_DMABUF_RENDERER=1`.

## Decision

- **Distribution:** Kubuntu 26.04 LTS. It uses the Ubuntu archive, kernel and NVIDIA packaging, so it is the most widely supported base for CUDA, Docker and Ollama.
- **Session:** Plasma on **Wayland**. X11 is not used.
- **Window control:** through KWin scripting over D-Bus; the other interfaces stay as in PLAN.md 6.3.
- **Tauri on NVIDIA:** the Tauri app sets `__NV_DISABLE_EXPLICIT_SYNC=1` at startup. It falls back to `WEBKIT_DISABLE_DMABUF_RENDERER=1` only if the app still fails; this is verified in Phase 3.
- **Host setup:** full-disk encryption at install (PLAN.md 12.13).

## Options

- **Ubuntu 26.04 LTS (GNOME, Wayland):** five years of standard support, but window control needs a GNOME Shell extension.
- **Fedora KDE:** newer packages, but NVIDIA comes from a third-party repository and releases are shorter-lived.
- **Arch-based (CachyOS and similar):** fastest-moving and tuned, but rolling updates add breakage risk on an always-on host.
- **X11 session:** no longer an official option on Ubuntu-family desktops.

## Consequences

- **+** Ubuntu compatibility for every runtime dependency, and window control without shell extensions.
- **+** One session type to test (R-17).
- **−** Three years of standard support instead of five. An upgrade to the next LTS is planned before April 2029.
- **−** KWin's scripting behaviour changes between Plasma releases. Contract tests in the Linux adapter catch this.

## Risk

Low. Planning only; reversible by reinstalling.

## Rollback

Ubuntu 26.04 LTS with GNOME is the fallback. Only the window-control adapter changes.
