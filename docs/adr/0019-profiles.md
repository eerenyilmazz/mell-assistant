# 0019. Profiles separate work and personal

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

The owner will use Mell for personal life and for his employer's code and issue tracker. Memory scopes (ADR 0005) separate topics inside one context, but the employer's data needs stronger separation: different cloud rules, different sites and repositories, and no mixing with personal memory. OpenClaw isolates agents per workspace for the same reason.

## Decision

1. A **profile** is the top-level isolation unit. Defaults: `personal` and `work`.
2. A profile owns:
   - its memory scopes
   - its conversations
   - its enabled capability packs
   - its browser profile and site allow-list (ADR 0015)
   - its allowed directories and repositories
   - its cloud, delegation and channel policies
3. Retrieval, tools and recipes never cross profiles. Switching profile is an explicit user action shown in the UI.
4. `work` defaults:
   - cloud models off
   - delegation only after per-repository, per-provider consent (ADR 0014)
   - channel notifications without content (ADR 0018)
5. The `profiles` table exists from Phase 1 with one `personal` row, so later phases need no data migration. `work` becomes usable with the packs in Phase 4.

## Options

- Memory scopes only — not enough: tools, sites and cloud rules would still be shared.
- Separate Mell installations — strongest isolation but double maintenance; reconsidered if the employer requires it (OD-11).

## Consequences

- **+** Clear answer to "can this data leave the machine?" per profile.
- **−** One more concept in the UI and every policy check takes the active profile.

## Risk

Low.

## Rollback

Use only `personal`; the column stays.
