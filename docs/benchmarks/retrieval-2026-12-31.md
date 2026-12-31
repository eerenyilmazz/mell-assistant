# Retrieval recall (2026-12-31)

76 facts (with distractors), 107 queries. Target: recall@5 ≥ 0.90 (PLAN 14.4).

| Method | recall@5 | MRR |
| --- | --- | --- |
| full-text (turkish) | 0.729 | 0.614 |
| vector bge-m3 | 0.972 | 0.920 |
| hybrid bge-m3 + full-text (RRF) | 0.944 | 0.837 |

- bge-m3 hybrid misses: retrieval-0082, retrieval-0092, retrieval-0093, retrieval-0095, retrieval-0103, retrieval-0104
- bge-m3 vector misses: retrieval-0032, retrieval-0082, retrieval-0093
