# Phase 3 Entry Review (P3-01)

Review of the decisions Phase 3 depends on ([work-breakdown.md](work-breakdown.md) section 5), on `main` as of 2026-12-31. Phase 3 starts after the development part of the Phase 2 gate ([ADR 0029](../adr/0029-development-before-the-host.md)).

## Decisions re-read

| ADR | Decision | Still holds? | Note |
| --- | --- | --- | --- |
| [0013](../adr/0013-single-linux-host.md) | One Linux host; Tauri for Linux only | Yes | Until the host exists, development runs on the Windows PC and under WSL 2 (ADR 0029); nothing in the product targets Windows |
| [0020](../adr/0020-kubuntu-lts-plasma-wayland.md) | Kubuntu 26.04, Plasma on Wayland, KWin scripting, Tauri NVIDIA environment | Yes | Unverified until the host: spikes S6 and S9 run there first. Packages P3-05 and P3-06 stay thin adapters behind interfaces so a failed spike changes an adapter only |
| [0027](../adr/0027-releases-and-updates.md) | Signed releases, updater with pre-update snapshot | Yes | The restore test it relies on passes (container mode, under WSL). The pipeline can be built now; installing and updating are checked on the host |

## What earlier phases taught

- Models name tools and folders loosely (spike S1): packs map user words to targets in their own code (as the device server now maps Turkish folder names), never trust the model's spelling.
- The approval flow now runs an approved call in the next turn (PLAN 9.4): Launch and Control calls in packs use it unchanged.
- Under WSL, systemd services cannot reach Docker Desktop: host-only behaviour has to be tested on the host, not inferred from WSL.
- Memory pressure on the PC stops long runs: the voice spike (S10) runs one engine at a time.

## Order

1. P3-02 capability packs and P3-03 tool server health (core, portable).
2. P3-07 spike S10 (needs only the GPU), then P3-08 voice loop core.
3. P3-04 apps and URLs, P3-09 Tauri shell, P3-10 release pipeline.
4. On the host: S6, S9, P3-05, P3-06, and the host side of P3-04, P3-08, P3-09 and P3-10.

No decision changed, so no ADR is superseded.
