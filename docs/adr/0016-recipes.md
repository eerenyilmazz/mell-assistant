# 0016. Recipes: learned workflows as reviewed, pinned data

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Repeating a multi-step task through an agent every time is slow, costly and exposed to prompt injection at every step. Others turn a successful agent run into a reusable script and fall back to the agent only when a step breaks:

- browser-use workflow-use generates a parameterised workflow from one run and falls back to the agent when a step fails.
- Stagehand caches resolved actions, validates the page before replay and falls back to inference on a miss.
- Skyvern generates code per block and regenerates it when a page changes.
- Agent Workflow Memory (ICML 2025) induces reusable workflows as guidance for the model.

None of them require the user to review the regenerated automation.

## Decision

1. A **recipe** is a versioned, parameterised sequence of **blocks** stored as **data in a constrained DSL** (validated by Zod), interpreted by first-party code. It is never generated JavaScript and never run with `eval`.
2. Block types:
   - deterministic: browser steps with selectors and a page precondition (URL pattern and element check), or a tool call with fixed arguments or typed parameters
   - **AI blocks** (explain, summarise, delegate) carry a procedural note as guidance; they remain model or agent steps with normal policy
3. **Lifecycle:**
   1. The first run is a normal orchestrated task with approvals.
   2. Mell proposes a recipe draft from that run.
   3. The user reviews it as a diff.
   4. On approval, the version is pinned by hash.
4. **Run:** one approval binds the recipe hash and the parameter values (PLAN.md 9.4). Each deterministic block checks its precondition before it acts.
5. **Drift:** if a block fails its precondition, the run pauses and the model attempts that block only. Any changed block becomes a new draft version that needs approval before it is pinned. It never self-heals silently.
6. **Taint:** parameters are typed. A value taken from tainted content cannot feed an External or Destructive block. Content read by a block taints the run as usual.

## Options

- No recipes; the agent does everything each time — cost, latency and injection exposure on every run.
- Generated scripts (Playwright code) — powerful, but code execution and harder to review.
- **Data-only DSL with an interpreter** — chosen.

## Consequences

- **+** Repeated tasks become fast, cheap and predictable, and shrink the injection surface.
- **+** Procedural memory (PLAN.md 10.1) gets a concrete, reviewable form.
- **−** The DSL limits what a recipe can express; complex logic stays in AI blocks.
- **−** Sites change; recipes need maintenance through the drift flow.

## Risk

Low to medium. An approved recipe can still perform External steps, so every External block keeps its own class and the run's single approval lists them.

## Rollback

Disable recipes; stored drafts and versions remain readable data.
