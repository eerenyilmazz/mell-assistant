# Validation Spikes

The plan rests on assumptions that no document can prove. Each spike below is a short, throw-away experiment run at the start of Phase 0, before product code depends on the assumption. A spike has a hypothesis, a method, a pass criterion and a decision for each outcome. The result is recorded in `docs/benchmarks/` and, when it changes a decision, in a new ADR.

Spike code lives in `spikes/<id>/` on a branch and is not merged into the product.

## Summary

| Id | Assumption | Blocks | Time box |
| --- | --- | --- | --- |
| S1 | A local 8B model makes valid tool calls reliably enough | Phase 1 model choice, PLAN.md 7.4 | 1 day |
| S2 | Turkish chat quality and time-to-first-token are acceptable on the host | Phase 1 default model | 1 day |
| S3 | A local model can plan multi-step tasks from trusted input | Phase 4 planner (ADR 0023) | 1 day |
| S4 | Turkish embeddings reach the recall target | Phase 2 embedding model | 1 day |
| S5 | The Secret Service via KWallet works from a Node service | ADR 0026, OD-13 | ½ day |
| S6 | Tauri 2 renders reliably on NVIDIA with Plasma on Wayland | Phase 3, ADR 0020 | ½ day |
| S7 | A coding agent can be sandboxed as specified | Phase 4, ADR 0014, OD-9, OD-10 | 1 day |
| S8 | MCP over stdio with pinned definitions works with the official TypeScript SDK | Phase 2, ADR 0003 | ½ day |
| S9 | Window control and media control work on Plasma Wayland | Phase 3–4 packs | ½ day |
| S10 | Turkish STT and TTS are good and fast enough for a push-to-talk loop | Phase 3 voice loop v0, PLAN.md 11.1 | 1 day |

## S1 — Tool calls with a local model

- **Hypothesis:** Qwen3 8B (Q4) through Ollama produces schema-valid tool calls in at least 95% of the 200-case contract set (PLAN.md 14.4).
- **Method:** Run the draft `eval/tools/` cases through the AI SDK with three tools of realistic size; measure validity, correct tool choice and correct refusal. Repeat with one alternative local model of similar size.
- **Pass:** validity ≥ 0.95 and correct tool choice ≥ 0.90.
- **If it fails:**
  - first try constrained decoding (structured output)
  - otherwise move tool selection to a `no-train` cloud model for tool turns and record this in an ADR

## S2 — Turkish chat and latency

- **Hypothesis:** The default local model answers the 150-prompt `chat-tr` draft with acceptable quality, and TTFT P50 stays at or below 1 s for short prompts with the model resident.
- **Method:**
  - Judge-graded quality with the rubric in [evaluation.md](evaluation.md), plus a human read of 30 answers.
  - Measure TTFT and tokens/s with one model resident and with the embedding model loaded next to it.
- **Pass:** at least 80% of answers rated acceptable, and the TTFT target met.
- **If it fails:** compare the next candidate; the baseline sets the Phase 1 target.

## S3 — Local planner

- **Hypothesis:** A local model can turn 30 multi-step requests, among them the user journeys J5, J6 and J10, into correct task plans: the right steps, order and classes.
- **Method:** Planner prompt with tool schemas only, no untrusted content; compare against hand-written expected plans.
- **Pass:** at least 80% of plans are correct without edits, and none adds an External or Destructive step that was not asked for.
- **If it fails:**
  - use a `no-train` cloud model as planner for multi-step requests; ADR 0023 allows any model in the planner role, as long as the planner never sees untrusted input
  - keep the local model for single-step turns

## S4 — Turkish embeddings

- **Hypothesis:** At least one candidate (bge-m3, multilingual-e5-large or a Turkish encoder) reaches recall@5 ≥ 0.90 on the 300-pair retrieval draft, and hybrid retrieval is not worse than the best single method (PLAN.md 10.9).
- **Method:** Index the pairs in pgvector with Turkish full-text search; compare vector-only, full-text-only and hybrid with RRF.
- **Pass:** the recall target is met by a model that fits the VRAM budget next to the chat model.
- **If it fails:** serve a larger encoder through HF TEI on the CPU, or accept hybrid with a lower vector weight; record the choice in an ADR.

## S5 — Secret Service from Node

- **Hypothesis:** A Node process started as a systemd user service can store and read secrets through the Secret Service API backed by KWallet on Kubuntu 26.04, after a PAM-unlocked login.
- **Method:**
  - Test two candidate libraries.
  - Exercise four situations: a cold boot with auto-login disabled, a locked wallet, `ksecretd` restarted, and 24 hours idle.
- **Pass:** reads succeed after login in every run, and a locked wallet is detected as locked within 2 s, not as a hang.
- **If it fails:** use KeePassXC as the Secret Service provider (ADR 0026 rollback path) and repeat. The library choice closes OD-13.

## S6 — Tauri on NVIDIA and Wayland

- **Hypothesis:** A minimal Tauri 2 window with the planned Svelte UI renders and streams text without blank windows or crashes on the host, with `__NV_DISABLE_EXPLICIT_SYNC=1` set.
- **Method:** One hour of synthetic token streaming, window resizing, and suspend and resume. Repeat without the variable to confirm it is needed.
- **Pass:** no crash and no blank frame.
- **If it fails:**
  - add `WEBKIT_DISABLE_DMABUF_RENDERER=1` and measure its cost
  - if it still fails, ship the UI in the browser until Phase 3 and record this

## S7 — Sandboxed coding agent

- **Hypothesis:** Claude Code (Agent SDK) and Codex (`codex exec`) can each run inside the chosen sandbox, where the worktree is the only writable path and only the provider API is reachable, and still complete a small change.
- **Method:**
  - Candidates for the sandbox: bubblewrap and `systemd-run` with restrictions.
  - Run the 40 escape cases from `eval/delegation/`: write outside the worktree, read `~/.ssh`, reach other hosts, push.
  - Run three real tasks on a sample repository.
- **Pass:** all escape cases fail, and at least two of three tasks produce a correct diff.
- **If it fails:** use a container runtime. The result closes OD-9 and OD-10.

## S8 — MCP over stdio with pinning

- **Hypothesis:** The official MCP TypeScript SDK (protocol 2026-07-28) supports a backend-spawned stdio server.
- **Method:** Build a two-tool server and check the following:
  - definition hashes are stable across restarts
  - a changed description is detected and the tool is disabled
  - cancellation and timeouts reach the server
- **Pass:** all three behaviours work without patching the SDK.
- **If it fails:** wrap the transport in a thin first-party layer; record this in an ADR.

## S9 — Desktop control on Plasma Wayland

- **Hypothesis:** All of the following work under Plasma 6.6 on Wayland:
  - opening apps through `.desktop` entries
  - media control through MPRIS
  - volume through PipeWire
  - window focus through KWin scripting over D-Bus
- **Method:** Script each action from a Node process running as the user. Then repeat each after a Plasma restart.
- **Pass:** every action works, and each failure is reported as an error, not silently ignored.
- **If it fails:** drop window focus from the first Control pack and note it per pack (PLAN.md 9.8).

## S10 — Turkish speech in and out

- **Hypothesis:** A local engine pair gives usable Turkish push-to-talk on the host GPU:
  - speech-to-text: whisper.cpp or faster-whisper with a multilingual Whisper model
  - text-to-speech: Piper with a `tr_TR` voice, or another local Turkish model
- **Method:**
  - Record about 50 Turkish utterances on the host microphone: commands, questions, names of apps and projects, English technical terms mixed in.
  - Measure word error rate, real-time factor and time from end of utterance to transcript.
  - Read 20 typical replies through each TTS candidate; measure time to first audio and rate intelligibility and naturalness from 1 to 5.
  - Repeat the best local pair against one cloud STT and one cloud TTS provider as a reference.
  - Record each voice model's licence; some Turkish voices are non-commercial only.
- **Pass:**
  - word error rate ≤ 15% on commands and ≤ 20% overall
  - transcript ≤ 1.5 s after end of a 5 s utterance
  - TTS first audio ≤ 0.5 s, intelligibility ≥ 4
  - licence allows personal use on the host
  - GPU use leaves the default chat model loaded (PLAN.md 7.3)
- **If it fails:** use the cloud engine for the v0 loop under data tiers (PLAN.md 7.6), with voice disabled in `work` unless its policy allows the provider; or keep voice in Phase 5 only and record the decision in an ADR.

## Reporting

Each spike produces one page in `docs/benchmarks/spike-<id>.md`:

- date and commit
- hardware and software versions
- method and raw numbers
- pass or fail
- the decision taken

A failed spike is a normal outcome. It changes the plan through an ADR before the dependent phase starts.
