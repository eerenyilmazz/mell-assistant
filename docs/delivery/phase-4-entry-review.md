# Phase 4 Entry Review (P4-01)

Review of the decisions Phase 4 depends on ([work-breakdown.md](work-breakdown.md) section 5), on `main` as of 2026-12-31, under [ADR 0029](../adr/0029-development-before-the-host.md).

## Decisions re-read

| ADR | Decision | Still holds? | Note |
| --- | --- | --- | --- |
| [0014](../adr/0014-orchestrator-and-coding-delegation.md) | Task plans; delegation through `CodingAgentPort` (Claude Agent SDK, Codex); Delegate class; worktree and sandbox; diff as output | Yes | The sandbox (OD-9) can be tried under WSL 2, which is Linux; the final check is on the host. Real agent runs need the owner's API keys |
| [0015](../adr/0015-browser-pack.md) | `mcp-browser` on a dedicated Chromium profile through Playwright; allow-list; open, read, same-origin navigate; interactive tools in Phase 6 | Yes | Runs under WSLg for development; the user signs in by hand |
| [0019](../adr/0019-profiles.md) | Profiles own memory, conversations, packs, browser profile, folders, policies | Yes | Packs are global today (P3-02): P4-03 scopes them per profile |
| [0021](../adr/0021-no-commits-in-work-profile.md) | No commits by Mell in `work` | Yes | |
| [0022](../adr/0022-multi-provider-models-with-data-tiers.md) | Providers as configuration, data tiers | Yes | Implemented (#62, #63) |
| [0023](../adr/0023-plan-then-execute-and-quarantined-reader.md) | Privileged planner, frozen plan, provenance labels, quarantined reader | Yes | The planner model comes from spike S3 |
| [0024](../adr/0024-approval-design-against-fatigue.md) | Ask less, distinct approvals, friction by risk, fail safe, measure | Yes | Partly in place (approval meter, typed confirm); plan approvals arrive with P4-06 |

## What earlier phases taught

- Spotify and YouTube need no new process: links and the apps pack (P3-04) cover "open" and "play"; only OS media controls need a host adapter (MPRIS).
- Models spell names and paths loosely (S1, S10): every pack resolves user words against what it knows.
- An approved call already runs in the next turn (#64): plan approvals reuse that path.
- Memory pressure stops long runs on the PC: spikes S3 and S7 run one model at a time.

## Order

1. P4-02 media pack (first visible exit criterion), P4-03 profiles.
2. P4-04 browser server.
3. P4-05 spike S3, then P4-06 plans and P4-07 quarantined reader.
4. P4-08 Write tools, P4-09 delegation.
5. P4-10 assisted memory, P4-11 routing, P4-12 gate review.

No decision changed, so no ADR is superseded.
