# Retrieval recall (2026-12-31)

150 facts (with distractors), 300 queries. Target: recall@5 ≥ 0.90 (PLAN 14.4).

| Method | recall@5 | MRR |
| --- | --- | --- |
| full-text (turkish) | 0.730 | 0.606 |
| vector bge-m3 | 0.957 | 0.893 |
| hybrid bge-m3 + full-text × 1 (RRF) | 0.930 | 0.796 |
| hybrid bge-m3 + full-text × 0.5 (RRF) | 0.950 | 0.827 |
| hybrid bge-m3 + full-text × 0.25 (RRF) | 0.957 | 0.846 |

- bge-m3 hybrid misses: retrieval-0010, retrieval-0030, retrieval-0032, retrieval-0034, retrieval-0067, retrieval-0082, retrieval-0092, retrieval-0093, retrieval-0095, retrieval-0126, retrieval-0159, retrieval-0171, retrieval-0176, retrieval-0179, retrieval-0183, retrieval-0222, retrieval-0236, retrieval-0242, retrieval-0244, retrieval-0279, retrieval-0297
- bge-m3 vector misses: retrieval-0032, retrieval-0068, retrieval-0082, retrieval-0093, retrieval-0126, retrieval-0136, retrieval-0159, retrieval-0171, retrieval-0176, retrieval-0240, retrieval-0264, retrieval-0276, retrieval-0279
