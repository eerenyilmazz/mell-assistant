# 0029. Development continues before the host exists

Status: accepted
Date: 2026-12-31 · Deciders: Eren

## Context

PLAN.md 15 says no phase after Phase 2 starts until the Phase 2 gate is passed. The gate includes checks that only the Kubuntu host can run (ADR 0020): Plasma on Wayland, KWallet with PAM unlock, full-disk encryption, scheduled backups under systemd, Tauri on NVIDIA. The host is planned as an external NVMe SSD with Kubuntu 26.04 on the development PC, and it is not available yet. Everything else in the gate is met on the development PC or under WSL 2 ([phase-2-gate.md](../delivery/phase-2-gate.md), [wsl-interim.md](../operations/wsl-interim.md)).

Waiting for the host would stop all work, although most of Phases 3–8 does not depend on the desktop it runs on.

## Decision

1. **The Phase 2 gate has two parts.**
   - The **development gate**: every criterion and threshold that can be checked on the development PC or under WSL 2. It is met, with evidence linked in the gate review.
   - The **host gate**: the checks that need Kubuntu (listed in the gate review). It stays open until the host exists.
2. **Later phases may start after the development gate.** Each work package is tagged:
   - `portable`: backend, UI, tool servers, packs, plans, delegation, channels, import. These are built and finished as usual.
   - `host`: anything that depends on Plasma, Wayland, KWin, PipeWire, KWallet, systemd on the host or Tauri on NVIDIA. These are built against their interfaces with fakes and contract tests. They count as done only after they pass on the host.
3. **No release before the host gate.** No version is tagged and Mell does not hold real personal data before the host gate passes. Until then it runs with synthetic data and test accounts only.
4. **Security rules do not change.** The Permission Engine, approvals, taint, data tiers and the other rules of PLAN.md 6.3, 6.8, 9, 10.6 and 12 apply to every package, portable or host.
5. **The host gate runs first on the host.** When the host exists, its checks run before any further feature work. The `host` packages are verified there.

## Options

- **Wait for the host** — keeps the gate as written, but stops all work for an unknown time.
- **Treat WSL 2 as the host** — would pass the gate, but WSL cannot show Plasma, KWallet, disk encryption or the Tauri risks (S6, S9), so the gate would mean less.
- **Split the gate and tag the packages** — chosen.

## Consequences

- **+** Work continues; the parts that do not depend on the desktop are finished now.
- **+** The gate keeps its meaning: nothing depending on the host is called done before it is checked there.
- **−** Some `host` packages may need rework if Plasma, KWin or Tauri on NVIDIA behave differently than planned (spikes S6, S9).
- **−** Two gate states to track instead of one.

## Risk

The main risk is building Phase 3 desktop control on assumptions that spike S9 later disproves. Mitigation: `host` packages stay thin adapters behind interfaces, so a failed spike changes an adapter, not the core.

## Rollback

If the host plan changes (for example to a different distribution or to Windows), write a new ADR that supersedes ADR 0020 and this one, and re-tag the `host` packages.
