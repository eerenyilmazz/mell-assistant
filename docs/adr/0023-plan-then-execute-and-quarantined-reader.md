# 0023. Plan-then-execute with a quarantined reader

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Mell's taint rule (ADR 0004, PLAN.md 9.3) blocks External and Destructive actions once untrusted content enters a turn, and it removes the exfiltration leg of the lethal trifecta. Two gaps remain once task plans and delegation exist (ADR 0014):

1. **Plan hijack.** In v0.1, tool results are fed back to the same model that proposes the next tool call. After reading a page, that model can add or change steps: Read, Launch, Write or Delegate. Those classes are not blocked in tainted turns.
2. **Coarse taint.** Taint is per turn. Mell cannot tell whether a specific argument came from the user or from a web page.

Published defences for this problem (checked 2026-11):

- **Google DeepMind's CaMeL** extracts control and data flow from the trusted query only. Untrusted data cannot change the program flow, and capabilities on each value stop exfiltration.
- **"Design Patterns for Securing LLM Agents against Prompt Injections"** (2025) describes six patterns. Among them are plan-then-execute, the dual LLM pattern and context minimisation. These patterns constrain what the agent can do on purpose.
- **Meta's Agents Rule of Two** (2025) says a session should have at most two of three properties: untrusted input, access to private data, and changing state or communicating externally. Without that, a human must approve.

## Decision

From Phase 4, when task plans exist:

1. **Privileged planner.** The planner sees only trusted inputs: the user's messages, confirmed memory, structured-only tool results and tool schemas. It produces the task plan. The plan is **frozen**: hashed, shown, and bound to its approvals.
2. **Code executes the plan.** Untrusted content never reaches the planner. Each value the executor handles carries a **provenance label**: `trusted`, or `untrusted(source)`.
3. **Quarantined reader.** A separate model call reads untrusted content (pages, files, tickets, agent output).
   - It has no tools, no memory and no conversation history (context minimisation).
   - It sees only the step's instruction and the content.
   - Its output must match the step's declared Zod schema.
   - All of its output stays `untrusted`.
   - It writes the "explain" answers that are shown to the user.
4. **Flow rules for untrusted values:**
   - They may be shown to the user and passed to another quarantined read.
   - They may be passed to Delegate in isolated mode, as task text shown on the approval.
   - They may **never** select a tool, add or reorder plan steps, or fill a parameter of an External, Destructive, Financial or Control-with-free-text call.
5. **Re-planning.** If the result of a step suggests more work, Mell proposes a **new plan**.
   - The planner sees only the typed fields from the quarantined reader's output, such as enums, numbers and booleans. It never sees raw content.
   - The new plan runs only after the user approves it, with the difference from the old plan shown.
6. The **turn-level taint rule stays as it is.** Provenance labels add stricter checks; they never relax one.

**Rule of Two mapping:**

| Component | Untrusted input | Private data | State change / external |
| --- | --- | --- | --- |
| Planner | No | Yes | Proposes only |
| Quarantined reader | Yes | No | No |
| Executor in a tainted plan | Yes (as labelled data) | Yes | Only with live human approval |

## Options

- Detection classifiers ("prompt-injection filters") — probabilistic. They may complement this design but never replace it (PLAN.md 9.1).
- Full CaMeL with a custom interpreter — strongest, but heavy. The recipe DSL (ADR 0016) and the plan executor already give most of its structure.
- **Plan-then-execute with a quarantined reader and provenance labels** — chosen.

## Consequences

- **+** A web page or ticket cannot add steps or choose tools; injection is limited to wrong text shown to the user.
- **+** Provenance labels give precise reasons in the approval UI ("this argument came from page X").
- **−** Two model calls for content-heavy steps; more latency and tokens.
- **−** Some tasks need an extra approval when re-planning.

## Risk

Low: this adds restrictions. Utility drops for open-ended "read and act" chains, as intended.

## Rollback

None planned. The turn-level taint rule remains as a fallback.
