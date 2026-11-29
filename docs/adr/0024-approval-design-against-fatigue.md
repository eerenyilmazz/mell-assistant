# 0024. Approval design against approval fatigue

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Much of Mell's safety rests on human approval: Delegate, Write, External, Destructive, re-planning (ADR 0023) and Telegram approvals (ADR 0018). When approvals are frequent and look alike, people approve without reading, and the control becomes a formality (threat model ASI09). Being asked too often also pushes users to turn safeguards off.

## Decision

1. **Ask less.**
   - Steps that cannot hurt run without approval inside a frozen plan: Read, Launch in pre-approved packs, structured Control.
   - Per-pack pre-approval covers repeated low-risk calls.
   - A plan gets **one approval** for its Write and Delegate steps together, listing each one.
   - External, Destructive and Financial steps always get their own approval.
2. **Make each approval distinct.** The dialog is built by code from the binding (PLAN.md 9.4), never from model text. It leads with what changes:
   - action class
   - exact targets
   - where each argument came from (provenance, ADR 0023)
   - data leaving the machine and to whom
   - taint source
   Class-specific colour and layout keep a Destructive approval from looking like a Launch.
3. **Friction scales with risk.**
   - Destructive and Financial approvals require typing or holding to confirm, not a single click, and are only possible on the host UI.
   - Delegate approvals show the full task text.
4. **Defaults fail safe.** Timeout means deny. There is no "approve all future" for External, Destructive, Financial or Delegate.
5. **Watch the behaviour.** Mell records approval count per day, the share approved, and time from showing to deciding.
   - If many risky approvals are decided in under two seconds, the UI says so once and suggests narrowing pre-approvals instead.
   - These metrics stay local and are visible in Activity.

## Options

- Approve everything per call — safest on paper, but leads to blind approval.
- Broad auto-approve — convenient, but defeats the controls.
- **Fewer, clearer and risk-scaled approvals** — chosen.

## Consequences

- **+** Approvals stay meaningful because they are rare for risky actions and distinct in form.
- **−** More UI work, and the metrics need care to avoid nagging.

## Risk

Low. Nothing becomes automatic that was not already allowed by the class policy (PLAN.md 9.2).

## Rollback

UI-level; revert to per-call approval without changing the classes.
