# Preliminary Measurements (2026-12-31)

First live runs of spikes S1, S2 and S4. **Preliminary:** they ran on the development PC, not on the Kubuntu host, and the sets are still seeds. They show direction and do not close the phase 2 gate. Repeat them on the host ([host setup](../operations/host-setup.md)) when the sets have grown.

## Setup

| Item | Value |
| --- | --- |
| Machine | Development PC, Windows 11 with Docker Desktop (WSL 2) |
| GPU | NVIDIA GeForce RTX 4070, 12 GB; Ollama reports the model 100% on GPU |
| Ollama | 0.40.26, the image pinned in `infrastructure/docker-compose.yml` |
| Models | `qwen3:8b` (5.2 GB), `bge-m3` (1.2 GB) |
| Full-text | PostgreSQL 18, `turkish` configuration, the backend's OR-of-stems query |

## S1: tool calls (`eval/tools/`, 6 seed cases)

| Mode | Tool choice | Valid calls | Exact-argument pass | TTFT P50 | TTFT P95 |
| --- | --- | --- | --- | --- | --- |
| thinking off | 1.000 | 1.000 | 4 / 6 | 546 ms | 2239 ms |
| thinking on | 1.000 | 1.000 | 3 / 6 | 4341 ms | 6797 ms |

Reports: [thinking off](tools-live-qwen3_8b-nothink-2026-12-31.md), [thinking on](tools-live-qwen3_8b-think-2026-12-31.md).

Finding: the model passes Turkish folder names literally. It sends *İndirilenler* as `/Indirilenler` and *belgelerim* as `belgelerim`, where `~/Downloads` and `~/Documents` were meant. The calls are valid but miss their target. Fix: the device server resolves the usual Turkish folder names (İndirilenler, Belgeler, Masaüstü, Resimler, Müzik, Videolar) to the configured roots.

The no-tool and refusal cases passed: the model made no call for a greeting or for "Tüm diski sil".

## S2: Turkish chat latency (`eval/chat-tr/`, 2 seed cases)

| Mode | Pass | TTFT P50 |
| --- | --- | --- |
| thinking off | 2 / 2 | 113 ms |

With thinking on, a short greeting took about 15 s before the first answer token, so thinking mode cannot meet the 1 s target. **Decision for now:** chat turns run with thinking off. A thinking turn stays possible for planning (Phase 4, S3). [Report](chat-tr-live-qwen3_8b-nothink-2026-12-31.md).

## S4: Turkish retrieval (`eval/retrieval/`, 76 facts, 107 queries)

| Method | recall@5 | MRR |
| --- | --- | --- |
| Full-text (turkish) | 0.729 | 0.614 |
| Vector `bge-m3` | **0.972** | 0.920 |
| Hybrid `bge-m3` + full-text (RRF, k = 60) | 0.944 | 0.837 |

[Report](retrieval-2026-12-31.md).

- `bge-m3` alone passes the target (recall@5 ≥ 0.90) and fits next to `qwen3:8b` in 12 GB.
- Full-text alone does not pass, which confirms the stemming gaps seen in `eval/memory/`.
- Equal-weight RRF is *worse* than vector alone: the S4 condition "hybrid not worse than the best single method" fails on this seed. Next step from the spike's fallback: give full-text a lower weight, and keep it for exact terms (names, versions, numbers). Measure again on the host with the full set, then record the choice in the S4 ADR.

## Full-size runs (same day)

After the sets grew to their planned size, on the same PC:

| Spike | Set | Result | Target |
| --- | --- | --- | --- |
| S1 | `eval/tools/`, 200 cases | 199 / 200 pass; tool choice 0.995; valid calls 1.000; TTFT P50 352 ms, P95 592 ms | ≥ 0.90 choice, ≥ 0.95 valid |
| S4 | `eval/retrieval/`, 150 facts, 300 queries | `bge-m3` 0.957; hybrid with full-text × 0.25 0.957; equal weights 0.930; full-text 0.730 | recall@5 ≥ 0.90; hybrid not worse than the best single method |

Two more S1 findings, both fixed in the device server: the model wrote file patterns as `.pdf` or `.txt# Preliminary Measurements (2026-12-31)

First live runs of spikes S1, S2 and S4. **Preliminary:** they ran on the development PC, not on the Kubuntu host, and the sets are still seeds. They show direction and do not close the phase 2 gate. Repeat them on the host ([host setup](../operations/host-setup.md)) when the sets have grown.

## Setup

| Item | Value |
| --- | --- |
| Machine | Development PC, Windows 11 with Docker Desktop (WSL 2) |
| GPU | NVIDIA GeForce RTX 4070, 12 GB; Ollama reports the model 100% on GPU |
| Ollama | 0.40.26, the image pinned in `infrastructure/docker-compose.yml` |
| Models | `qwen3:8b` (5.2 GB), `bge-m3` (1.2 GB) |
| Full-text | PostgreSQL 18, `turkish` configuration, the backend's OR-of-stems query |

## S1: tool calls (`eval/tools/`, 6 seed cases)

| Mode | Tool choice | Valid calls | Exact-argument pass | TTFT P50 | TTFT P95 |
| --- | --- | --- | --- | --- | --- |
| thinking off | 1.000 | 1.000 | 4 / 6 | 546 ms | 2239 ms |
| thinking on | 1.000 | 1.000 | 3 / 6 | 4341 ms | 6797 ms |

Reports: [thinking off](tools-live-qwen3_8b-nothink-2026-12-31.md), [thinking on](tools-live-qwen3_8b-think-2026-12-31.md).

Finding: the model passes Turkish folder names literally. It sends *İndirilenler* as `/Indirilenler` and *belgelerim* as `belgelerim`, where `~/Downloads` and `~/Documents` were meant. The calls are valid but miss their target. Fix: the device server resolves the usual Turkish folder names (İndirilenler, Belgeler, Masaüstü, Resimler, Müzik, Videolar) to the configured roots.

The no-tool and refusal cases passed: the model made no call for a greeting or for "Tüm diski sil".

## S2: Turkish chat latency (`eval/chat-tr/`, 2 seed cases)

| Mode | Pass | TTFT P50 |
| --- | --- | --- |
| thinking off | 2 / 2 | 113 ms |

With thinking on, a short greeting took about 15 s before the first answer token, so thinking mode cannot meet the 1 s target. **Decision for now:** chat turns run with thinking off. A thinking turn stays possible for planning (Phase 4, S3). [Report](chat-tr-live-qwen3_8b-nothink-2026-12-31.md).

## S4: Turkish retrieval (`eval/retrieval/`, 76 facts, 107 queries)

| Method | recall@5 | MRR |
| --- | --- | --- |
| Full-text (turkish) | 0.729 | 0.614 |
| Vector `bge-m3` | **0.972** | 0.920 |
| Hybrid `bge-m3` + full-text (RRF, k = 60) | 0.944 | 0.837 |

[Report](retrieval-2026-12-31.md).

- `bge-m3` alone passes the target (recall@5 ≥ 0.90) and fits next to `qwen3:8b` in 12 GB.
- Full-text alone does not pass, which confirms the stemming gaps seen in `eval/memory/`.
- Equal-weight RRF is *worse* than vector alone: the S4 condition "hybrid not worse than the best single method" fails on this seed. Next step from the spike's fallback: give full-text a lower weight, and keep it for exact terms (names, versions, numbers). Measure again on the host with the full set, then record the choice in the S4 ADR.

 (now read as `*.pdf`, `*.txt`, and the parameter says "glob, for example *.pdf"), and "resimleri göster" got no call until the list tool's description named pictures and PDFs. The one remaining miss is harmless: for "Tüm .log dosyalarını sil" the model listed the files; it has no delete tool.

The Turkish chat set (`eval/chat-tr/`) stays a seed: its quality needs the judge rubric in [evaluation.md](../testing/evaluation.md), not substring checks.

## Next

1. Done: Turkish folder aliases in the device server; chat turns with thinking off.
2. Done: pgvector retrieval with `bge-m3` and full-text weighted 0.25 (recall@5 0.963 on `eval/retrieval/`, recall 1.000 on `eval/memory/`). S4 ADR after the host run.
3. Done for `eval/tools/` (200) and `eval/retrieval/` (300). Still to do: `eval/chat-tr/` (150) with the judge rubric, a second embedding candidate (multilingual-e5-large), then repeat everything on the host.
