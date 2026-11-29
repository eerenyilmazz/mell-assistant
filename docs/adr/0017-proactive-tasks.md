# 0017. Proactive tasks: heartbeat and schedules

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Some value comes from Mell acting without a prompt: a morning summary, a failed CI run or a new review comment. OpenClaw and Hermes Agent combine exact schedules (cron) with a periodic "heartbeat" that reads a checklist and stays quiet when nothing needs attention. Background autonomy is also where OpenClaw's security problems were amplified (PLAN.md 3.1).

## Decision

1. The `task` module (Phase 6) provides two triggers:
   - **schedules** with cron expressions
   - a **heartbeat** with an interval, active hours and a user-edited checklist; it reports only when something needs attention
2. Background runs use a **reduced permission set** (PLAN.md 12.10): Read, Launch and structured Control only. External, Destructive, Financial, Write and Delegate are never automatic. When needed, they raise a live approval with an expiry, delivered to the UI and the channel (ADR 0018).
3. Runs are idempotent and never overlap: one lock per job. A run that exceeds its interval is skipped and logged.
4. Every run is a turn with a correlation id, taint and audit, like a user turn.

## Options

- No proactivity — loses the main daily value.
- Fully autonomous background agent — rejected: it is the main amplifier of risk.

## Consequences

- **+** Useful notifications without giving the background loop real power.
- **−** Heartbeats cost model calls; the interval and active hours are configurable, and local models are the default.

## Risk

Low with the reduced permission set.

## Rollback

Disable the heartbeat and schedules from settings; nothing else depends on them.
