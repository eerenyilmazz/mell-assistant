# 0021. No commits by Mell in the work profile

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

OD-11 asked whether the employer allows its code and tickets in Mell. The owner answered on 2026-11-29: the code may be used, but Mell must not commit. ADR 0014 treats commit, push and pull request as separate approved steps, and ADR 0019 defines the `work` profile. This ADR adds a stricter rule for `work` and does not change either ADR.

## Decision

In the `work` profile:

1. Mell and delegated coding agents never commit, push or open pull requests. These steps are unavailable in that profile, not just behind an approval.
2. Any commit an agent makes inside its sandboxed worktree is discarded. Only the diff against the base revision leaves the sandbox.
3. The diff is applied to the user's working tree as **uncommitted changes** after a Write approval, or kept as a patch file. The user reviews and commits it.
4. Nothing written by Mell adds author or co-author lines to the employer's history.

## Options

- Allow commits behind an approval — rejected: the employer's condition is no commits.
- Deliver only a patch file — kept as an option per run; applying to the working tree is the default for speed.

## Consequences

- **+** Matches the employer's condition by construction.
- **−** The user always does the final commit.

## Risk

Low.

## Rollback

Superseding ADR if the employer's policy changes.
