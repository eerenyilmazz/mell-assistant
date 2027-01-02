# 0031. Mell proposes improvements to itself; the owner approves each one

Status: accepted
Date: 2027-01-02 · Deciders: Eren

## Context

The owner wants Mell to keep improving: learn about him, gain skills, move to better models, and change how it looks and works, always with his approval. Parts are decided already: memory candidates (ADR 0005), recipes (ADR 0016), persona settings (ADR 0028), manual model choice (ADR 0006). Nothing covers Mell proposing a model, setting, interface or code change. Agents that rewrite their own skills or code without review drift, and can loosen their own limits step by step.

## Decision

1. Mell may only **propose**. Nothing takes effect before the owner approves that one proposal; approvals are never given in bulk or ahead of time.
2. A proposal states what changes, why (the evidence), the risk, how it was measured and how to undo it.
3. Each kind has one path:

   | Kind | Path |
   | --- | --- |
   | Fact, preference, procedure | Memory candidate in the review queue (ADR 0005) |
   | Repeated task | Recipe draft (ADR 0016) |
   | Model | Evaluation sets, candidate against current; switched only if no set gets worse |
   | Setting, theme, layout | Settings diff; the old version is kept |
   | Code, interface code | Pull request by a delegated agent (ADR 0014); CI must pass; only the owner merges |

4. **Never proposed by Mell:** the Permission Engine, approvals, taint, data tiers, secrets, audit log, security tests and their thresholds, the persona's hard limits, and this loop. A diff that touches them is dropped by a path check in code, not by the model's judgement.
5. Evidence comes from content-free records (failures, refusals, rejected approvals, repeated requests) and from what the user wrote. Text from tools or pages can never start or shape a proposal.
6. A rejected proposal is not raised again without new evidence. The number of open proposals is capped (ADR 0024).
7. Order: memory candidates now (P4-10); models and settings once there is daily use on the host; code after delegation (P4-09). Mell's code runs in the `personal` profile only (ADR 0021).

## Options

- **No self-improvement** — safest, but every improvement waits for the owner to notice the need.
- **Autonomous improvement with rollback** — fastest, but it drifts, and one poisoned input could weaken a safeguard before anyone looks.
- **Reviewed proposals** — chosen.

## Consequences

- **+** Mell improves from real use, and every change has a reason, a measurement and a way back.
- **−** Slower than autonomous learning, and reviews cost attention.
- **−** Improvements to the protected parts stay manual work.

## Risk

Medium. A harmful proposal could look reasonable. Mitigation: the protected list is enforced in code, evaluation sets and CI gate each proposal, and the owner decides.

## Rollback

Turn proposals off; approved changes stay and are undone one by one (previous model, settings version or a reverted pull request).
