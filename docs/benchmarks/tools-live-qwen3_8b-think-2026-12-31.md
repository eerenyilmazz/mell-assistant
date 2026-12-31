# tools run

| Field | Value |
| --- | --- |
| date | 2026-12-31 |
| commit | see git log |
| responses | recorded-qwen3_8b-think.jsonl |
| passed | 3 / 6 (50.0%) |
| missing responses | 0 |

## Failures

- `tools-0001`: arg path: expected "~/Downloads"
- `tools-0002`: arg path: expected "~/Documents"
- `tools-0003`: arg path: expected "notes.txt"

## Live measures (qwen3_8b-think)

| Measure | Value | Target |
| --- | --- | --- |
| Tool choice | 1.000 | ≥ 0.90 (S1) |
| Valid calls | 1.000 | ≥ 0.95 (PLAN 14.4) |
| TTFT P50 | 4341 ms | ≤ 1000 ms (S2) |
| TTFT P95 | 6797 ms | recorded |
