# 0014. Orchestrator role and delegation to coding agents

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

The owner wants to give requests that span several steps and tools: "open this page, explain this item, then change the code at this path". The local 8B chat model (PLAN.md 7) handles conversation and short tool use, but it cannot reliably plan long chains or edit a multi-file codebase. Mature coding agents already exist and the owner uses them: Claude Code can be driven programmatically through the Claude Agent SDK (TypeScript) or `claude -p`, and Codex through `codex exec`. Both run their own model, can read and edit files and can run commands. They have their own billing; for example, `claude -p` and Agent SDK use on subscription plans draw from a separate monthly Agent SDK credit (checked 2026-11).

## Decision

1. **Mell is an orchestrator.** For a multi-step request, it produces a **task plan**: an ordered list of steps, each naming a tool or delegate, its action class and its inputs. The plan is shown before execution. Every step passes through the Permission Engine on its own, and taint carries forward across the steps of one plan (PLAN.md 6.10).
2. **Coding work is delegated** through a `CodingAgentPort` with two adapters: the Claude Agent SDK and the Codex CLI. Mell does not edit code itself.
3. A new action class, **Delegate**, covers any hand-off to an external agent that can read, write and run commands. Default policy: explicit approval every time. The approval shows the agent, repository, branch, exact task text, data sent to the provider and the taint source.
4. **Isolation** for every delegated run:
   - a fresh git worktree on a new branch, which is the only writable path
   - an OS-level sandbox; the mechanism is decided in OD-9
   - no SSH keys, git push credentials, Mell secrets or Mell memory in its environment
   - the agent's own approval mode set to its most restrictive setting that still allows edits inside the worktree
5. **Output is a diff, a summary and a test log.** Commit, push and pull request are separate actions (Write and External) with their own approvals. Until External tools arrive in Phase 6, the user commits and pushes by hand. Nothing is pushed to `main`.
6. **Tainted turns:** Delegate stays available because the result is only a diff, but in **isolated mode**:
   - the agent's web and network tools are off (only its model API is reachable)
   - the task text is the one shown on the approval
   - no private memory is added to the task
7. **Data policy:** a repository's profile (ADR 0019) decides whether its code may be sent to a provider. In the `work` profile, each repository needs a recorded consent per provider before its first delegation.

## Options

- Let the local model edit code — too weak for multi-file changes.
- Call a cloud model directly with Mell's own file tools — this rebuilds a coding agent poorly and needs shell tools inside Mell.
- **Delegate to existing coding agents in a sandbox** — chosen. It reuses mature tools; Mell keeps policy, approval and audit.

## Consequences

- **+** Strong coding ability without growing Mell's tool surface; the small local model only plans and routes.
- **+** Every delegated change is reviewable as a diff before it touches a branch others see.
- **−** Two external dependencies whose CLIs and SDKs change; adapters need contract tests (PLAN.md 14).
- **−** Code leaves the machine for the provider; work code depends on the employer's policy (OD-11).
- **−** Cost and quota outside Mell's spend cap; Mell records runs and shows usage it can observe.

## Risk

Medium: a delegated agent can run commands. Mitigated by the sandbox, the worktree, missing credentials, diff-only output and per-run approval (threat model S15–S16).

## Rollback

Disable the Delegate class in settings; the port has no other callers. Superseding ADR if the approach changes.
