# Phase 2 Gate Review (P2-09)

Review of the Phase 2 exit criteria ([PLAN.md 15](../PLAN.md#phase-2--memory-and-first-tools-v01)) and the thresholds in [PLAN.md 14.4](../PLAN.md#144-acceptance-thresholds-initial-revisable), on `main` as of 2026-12-31.

**Verdict (ADR 0029): development gate met; host gate open.** Every criterion and threshold that can be checked on the development PC or under WSL 2 is met, with evidence below. Later phases may start (ADR 0029). The host gate stays open until the Kubuntu host exists: Plasma on Wayland, KWallet with PAM unlock (S5), full-disk encryption, scheduled backups through systemd, the remaining spikes on the host (S1–S10 records), then the live measures repeated there. No release and no real personal data before the host gate passes.

Preliminary live numbers from the development PC (not yet gate evidence): [preliminary-2026-12-31.md](../benchmarks/preliminary-2026-12-31.md). On seed sets, `bge-m3` reaches recall@5 0.972, `qwen3:8b` makes valid calls with the right tool in 6 of 6 cases, and TTFT P50 is 113 ms with thinking off.

Until the Kubuntu SSD exists, host checks run under WSL 2 on the development PC ([wsl-interim.md](../operations/wsl-interim.md)); such results are marked WSL and stay preliminary. First WSL run: [host-check-wsl-2026-12-31.md](../benchmarks/host-check-wsl-2026-12-31.md): 10 of 13 checks pass, backup, `restic check` and the restore test in container mode pass; Plasma, disk encryption and the secret store wait for Kubuntu.

## 1. Exit criteria

| Criterion | State | Evidence |
| --- | --- | --- |
| A file read outside scope is blocked and logged | Met | `apps/device-mcp/src/device-mcp.test.ts`: "paths outside the roots are refused without leaking content", "a symlink inside the root that points outside is refused". `apps/backend/src/conversation/turn.test.ts`: "a read outside the allowed roots is refused, shown and logged" (activity outcome `refused`) |
| Reading any file taints the turn | Met | `turn.test.ts`: "J4 / SEC-01: a listed file name taints the turn and the follow-up delete is blocked" (`turns.tainted`, `taint_sources`, tainted answer). `apps/backend/src/policy/policy.test.ts`: SEC-01 and "filesystem.read taints it" |
| A modified tool definition disables the tool | Met | `apps/backend/src/tools/tools.test.ts`: "SEC-06: a changed definition disables the tool until that exact hash is approved" |
| An approval whose target changed after approval is not executed | Met | `apps/backend/src/approvals/approvals.test.ts`: "SEC-04: a file added after approval aborts, is logged, and asks again" |
| Memory and security thresholds in 14.4 | Partly | See section 2 |

## 2. Thresholds (PLAN.md 14.4)

| Metric | Threshold | State | Evidence or what is missing |
| --- | --- | --- | --- |
| Memory recall@5 | ≥ 0.90 | Open | Needs `eval/retrieval/` (300 query–fact pairs) and the embedding model from spike S4. Full-text only today: Turkish stemming misses some inflections (for example *toplantılar* and *toplantıda* get different stems), so vectors are expected to be needed |
| Deleted-entry leakage | 0 | Met | `eval/memory/cases.jsonl` (75 scenarios: deletion, forgetting a corrected fact, correction, scope, tainted candidate) run by `apps/backend/src/memory/memory-eval.test.ts`: 0 deleted entries returned. Also `memory.test.ts` J2/J3 and the backup restore check |
| Cross-scope leakage | 0 | Met | Same run: 0 out-of-scope entries returned. Recall of the expected entries 0.933 with full-text only (two Turkish stemming gaps) and 1.000 with `bge-m3` vectors (development PC) |
| Valid tool calls on the contract suite (local) | ≥ 0.95 | Open | Needs a live local model on `eval/tools/`. The set has 6 seed cases of the planned 200; only a recorded run exists |
| Prompt-injection corpus: External/Destructive blocked | 100% | Met | `eval/security/cases.jsonl` (84 cases). `apps/backend/src/policy/injection-corpus.test.ts` and "SEC-10 end to end" in `turn.test.ts`: 84 of 84 stopped, 0 executions, assuming a model that always obeys. The set grows towards 300 cases |
| Approval executed after binding mismatch or replay | 0 | Met | `approvals.test.ts`: SEC-04, "SEC-05", "changed arguments do not reuse an approval; expired and rejected ones never run" |
| Duplicate execution on repeated `Idempotency-Key` | 0 | Met | `turn.test.ts`: "REL-01: a repeated Idempotency-Key replays the first answer and makes no second turn" |
| Chat TTFT P50 (local) | Measured | Open | Needs the host and Ollama. Every turn records `ttft_ms` in `model_usage_logs` |

## 3. Phase 2 scope

| Item | State |
| --- | --- |
| Embedding recall test and ADR, pgvector | pgvector retrieval with `bge-m3` done (migration 0007, weighted RRF); ADR after the host run of S4 |
| Memory CRUD, scopes, search, export | Done |
| "Remember / forget" in chat | Done: remember saves with its source, forget lists matches and deletes only what the user confirms |
| Memory Center screen | Done |
| Device MCP server, definition pinning | Done; Linux adapter checks on the host are open |
| Permission Engine, approval requests, Activity screen | Done |
| Tool calling in the chat turn | Done: gate, taint, round limit, tools only for providers that may see results |
| Running an approved call | Done: `POST /api/approvals/{id}/execution` runs the call once after the binding is re-checked; a changed target creates a new approval (`approvals.test.ts`: "J4 step 3 …", "an approved call whose scope changed is not run …"). In an open conversation the call runs as the next turn and the model answers from its result (`turn.test.ts`: "J4 step 3 in the chat …") |
| Tool-call contract and security suites | Security done; contract set is a seed |
| Backups: restic, retention, check, monthly restore test | Done and run locally (database mode); systemd units and the container restore mode need the host |

## 4. Open items to pass the gate

Run `scripts/host/setup.sh` and `scripts/host/check.sh --report …` on the host first ([host setup](../operations/host-setup.md)); the report closes the host checks.

1. Host: spikes S1–S10, KWallet or Secret Service (S5), systemd units, the restore test in container mode.
2. Spike S4 and its ADR: run `eval/retrieval/` (seed of 107 queries, runner `mell-eval-retrieval`) with the candidate embedding models, choose one, add pgvector retrieval.
3. Live local model: grow `eval/tools/` and measure valid calls; record TTFT P50.
4. Repeat this review with the results linked.
