# tools run

| Field | Value |
| --- | --- |
| date | 2026-12-31 |
| commit | see git log |
| responses | recorded-qwen3_8b-nothink.jsonl |
| passed | 4 / 6 (66.7%) |
| missing responses | 0 |

## Failures

- `tools-0001`: arg path: expected "~/Downloads"
- `tools-0002`: arg path: expected "~/Documents"

## Live measures (qwen3_8b-nothink)

| Measure | Value | Target |
| --- | --- | --- |
| Tool choice | 1.000 | ≥ 0.90 (S1) |
| Valid calls | 1.000 | ≥ 0.95 (PLAN 14.4) |
| TTFT P50 | 546 ms | ≤ 1000 ms (S2) |
| TTFT P95 | 2239 ms | recorded |
