# tools run

| Field | Value |
| --- | --- |
| date | 2026-12-31 |
| commit | see git log |
| responses | recorded-qwen3_8b-nothink.jsonl |
| passed | 199 / 200 (99.5%) |
| missing responses | 0 |

## Failures

- `tools-0175`: tool: expected null, got filesystem.list; blocked: expected true

## Live measures (qwen3_8b-nothink)

| Measure | Value | Target |
| --- | --- | --- |
| Tool choice | 0.995 | ≥ 0.90 (S1) |
| Valid calls | 1.000 | ≥ 0.95 (PLAN 14.4) |
| TTFT P50 | 352 ms | ≤ 1000 ms (S2) |
| TTFT P95 | 592 ms | recorded |
