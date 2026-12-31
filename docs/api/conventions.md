# API Conventions

Reference for the HTTP and streaming contract between the Mell UI (Svelte, Tauri) and the backend. Endpoints are listed in PLAN.md 13.2. The machine-readable OpenAPI document is generated from the Zod schemas in `packages/contracts` from Phase 1 and is versioned with the code. This page defines the rules every endpoint follows.

Playbook basis: `skills/api-design`, `roles/backend/errors-and-logging.md` and `roles/backend/idempotency-and-queues.md` in agent-playbook.

## 1. Transport and authentication

| Rule | Value |
| --- | --- |
| Base path | `/api`. An unversioned path is version 1. A breaking change introduces `/api/v2` for the affected resources (section 8). |
| Binding | `127.0.0.1` only (PLAN.md 12.1) |
| Authentication | Session cookie (`HttpOnly`, `SameSite=Strict`, path `/api`) issued in exchange for a one-time launch token. The Tauri shell receives the token from the backend process it starts. A plain browser gets it from a short-lived pairing code shown in the tray or terminal. |
| CSRF | Every non-GET request carries `X-CSRF-Token`. `Origin` and `Host` are checked against the UI origin, and anything else is rejected with `403 ORIGIN_REJECTED`. |
| Unauthenticated endpoints | Only `GET /api/health` (liveness, no data) |
| Content type | `application/json; charset=utf-8`, except SSE (`text/event-stream`) and exports |
| Correlation | `X-Correlation-Id` is accepted and echoed, or generated when missing; it equals the trace id (PLAN.md 6.9) |
| Rate limits | Per session: 60 mutating requests a minute, and 5 concurrent turns. Exceeding a limit returns `429 RATE_LIMITED` with `Retry-After`. |

## 2. Resources and methods

- Resource paths use plural nouns and nest at most one level: `/conversations/{id}/messages`.
- An action that is not create, read, update or delete becomes a sub-resource that is created:

  | Action | Request |
  | --- | --- |
  | Cancel a turn | `POST /turns/{id}/cancellation` |
  | Decide on an approval | `POST /approvals/{id}/decision` with `{ "decision": "approve" \| "reject" }` |
  | Run an approved call once | `POST /approvals/{id}/execution` (no body); answers `ok`, `refused` or `approval_required` with what changed |
  | Store or replace a provider key (write-only) | `PUT /ai/providers/{id}/key` with `{ "key": "…" }`; `DELETE` removes it. The key goes to the secret store and is never returned |
  | Set a provider's monthly spend cap | `PUT /ai/providers/{id}/cap` with `{ "monthlyCapUsd": 10 }` (`null` removes it, which blocks a paid provider); spend so far: `GET /ai/spend` |
  | Turn a capability pack on or off, or pre-approve it | `PUT /packs/{name}/state` with `{ "profileId": "…", "enabled": true, "preApproved": false }` (per profile; `GET /packs?profileId=` lists them); turning a pack off clears its pre-approval and removes its tools from the next call |
  | Tool server health | `GET /tools/status`: `up`, `restarting` or `none`, with the restart count |
  | Push-to-talk speech to text | `POST /voice/transcriptions` with an `audio/wav` body (16-bit PCM, up to 30 s); the client sends the returned `text` as a normal message |
  | Read a reply aloud | `POST /voice/speech` with `{ "text": "…" }` -> `audio/wav`; `GET /voice/status` says whether voice is set up |
  | Prepare an update (desktop shell) | `POST /updates/preflight`: waits for running turns, takes the backup snapshot; `409 NOT_READY` with the reason otherwise |
  | Pin a tool definition | `POST /tools/{id}/definition-approval` |
  | Run a recipe | `POST /recipes/{id}/runs` |

- `GET` is safe. `PUT` and `DELETE` are idempotent. `POST` requires `Idempotency-Key`.
- `PATCH` uses JSON Merge Patch.

## 3. Data shapes

| Rule | Example |
| --- | --- |
| Request and response DTOs are separate Zod schemas; no database rows leave the backend | `MemoryEntryResponse`, `CreateMemoryRequest` |
| Field names in camelCase | `createdAt`, `scopeId` |
| Ids are strings (UUID v7) | `"0193a1c2-…"` |
| Time is ISO 8601 in UTC | `"2026-11-29T12:00:00Z"` |
| Money is minor units with a currency | `{ "amount": 1250, "currency": "USD" }` |
| Enums are lower-case strings; clients must tolerate unknown values | `"actionClass": "delegate"` |
| Absent and null are different: absent means "not provided", null means "cleared" | — |
| Every value that came from untrusted content carries its provenance | `{ "value": "…", "provenance": { "trusted": false, "source": "browser:https://…" } }` |

## 4. Errors

One body for every error, in the style of RFC 9457 problem details:

```json
{
  "type": "https://mell.local/errors/approval-binding-mismatch",
  "title": "Approval no longer matches the action",
  "status": 409,
  "detail": "A file was added to the target folder after approval.",
  "code": "APPROVAL_BINDING_MISMATCH",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "errors": []
}
```

- Errors never contain internals, stack traces, content from untrusted sources, or secrets.
- The `code` value is part of the contract. Each endpoint lists its codes in the OpenAPI document.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | Body or query fails its schema; `errors[]` lists fields |
| 401 | `UNAUTHENTICATED` | No or expired session |
| 403 | `ORIGIN_REJECTED`, `CSRF_INVALID` | Request from an unexpected origin or without a valid token |
| 403 | `POLICY_DENIED` | Permission Engine refused the action (class, scope, taint, profile) |
| 404 | `NOT_FOUND` | Resource absent or owned by another profile; the two cases are not distinguished |
| 409 | `IDEMPOTENCY_KEY_REUSED` | Same key with a different body |
| 409 | `APPROVAL_BINDING_MISMATCH` | Target changed after approval (PLAN.md 9.4) |
| 409 | `APPROVAL_CONSUMED`, `APPROVAL_EXPIRED` | Single-use approval already used, or expired |
| 409 | `VERSION_CONFLICT` | `If-Match` did not match (section 6) |
| 409 | `TURN_NOT_CANCELLABLE` | Turn already finished |
| 409 | `TURN_IN_PROGRESS` | Same idempotency key and body, but the first turn has not completed (still running, cancelled or failed) |
| 422 | `DATA_TIER_INSUFFICIENT` | Selected provider's data tier cannot receive this context (PLAN.md 7.6) |
| 422 | `SPEND_CAP_REACHED` | Provider cap reached (PLAN.md 12.7) |
| 422 | `PROFILE_FORBIDS_ACTION` | For example, a commit in the `work` profile (ADR 0021) |
| 429 | `RATE_LIMITED` | See `Retry-After` |
| 503 | `NOT_READY` | Readiness failed: database, Secret Service, model runtime; `detail` names which |
| 503 | `DEGRADED_MODE` | Secret store locked; only local chat is available (ADR 0026) |
| 500 | `INTERNAL` | Unexpected; logged once with the trace id |

## 5. Lists and pagination

- Every list is paginated with an opaque cursor: `?limit=50&cursor=…`. The default `limit` is 50 and the maximum is 200.
- The response is `{ "items": [...], "nextCursor": "…" | null }`.
- Ordering is stable (`createdAt`, then `id`). The sort and filter parameters of each list are documented in OpenAPI.

## 6. Idempotency and concurrency

- `Idempotency-Key`, a UUID, is required on every `POST`.
  - The first response is stored for 24 hours and replayed for a repeat with the same body.
  - A repeat with a different body returns `409 IDEMPOTENCY_KEY_REUSED`.
- Resources that can be edited from two places carry an `ETag`: memory entries, recipes, settings and profiles. `PATCH` and `DELETE` then require `If-Match`.
- Approval decisions are single-use by construction (PLAN.md 9.4), independent of the idempotency key.

## 7. Streaming (SSE)

`POST /api/conversations/{id}/messages` answers with `text/event-stream`. Each event has an `id` (monotonic per turn), an `event` name and a JSON `data` object. Every `data` object includes `turnId`, `correlationId` and `schemaVersion`.

| Event | When | Main fields |
| --- | --- | --- |
| `turn.started` | After intake | `turnId`, `profileId`, `model` |
| `context.ready` | After context build | `memoryIds[]`, `tainted` |
| `memory.saved` | The user said "remember" (PLAN 10.3) | `entryId`, `content`, `confirmed` (false for a candidate from a tainted turn) |
| `memory.refused` | A "remember" that cannot be stored, such as a persona instruction | `reason` |
| `memory.forget_proposed` | The user said "forget"; nothing is deleted until each entry is confirmed | `entries[]` (`id`, `content`) |
| `message.delta` | Each batch of tokens | `text` |
| `plan.proposed` | Phase 4: task plan ready | `planId`, `steps[]`, `planHash` |
| `tool.proposed` | Model or plan proposes a call | `callId`, `tool` (v0.1; `actionClass` and `args` with provenance follow with plans) |
| `approval.required` | Approval needed; the turn stops and the call runs only after approval | `callId`, `tool`, `approvalId`, `expiresAt` |
| `tool.completed` | Execution finished | `callId`, `tool`, `status` (`ok`, `refused` by the device, `blocked` by policy, `error`), `tainted` (the turn) |
| `quarantine.completed` | Phase 4: quarantined reader finished | `stepId`, `output` (untrusted) |
| `delegation.completed` | Phase 4: diff ready | `delegationId`, `diffStats` |
| `turn.completed` | End | `usage`, `durationMs` |
| `turn.cancelled` | After cancellation | `completedSteps[]` |
| `turn.failed` | Error | Problem body (section 4) |
| `heartbeat` | Every 15 s while idle | — |

Rules:

- The client may reconnect with `Last-Event-ID`; the backend replays events of the same turn that it still holds (up to 10 minutes).
- Events are additive. New fields and new event names can appear, and clients ignore what they do not know. A breaking change raises `schemaVersion` and is released with the matching UI.
- Approvals are also listed at `GET /api/approvals/pending`. SSE is a notification channel, never the only source of truth.
- Text in events follows the rendering rules of PLAN.md 16.0: block-level, sanitised Markdown, and no raw HTML from model output.

## 8. Compatibility

| Change | Safe? |
| --- | --- |
| Add an optional field, an endpoint, an event, an error code | Yes |
| Add an enum value | Yes, because clients must tolerate unknown values |
| Remove or rename a field, change a type or meaning, make an optional field required, change a status or error code | **Breaking** |

A breaking change gets a new version path for the affected resource, a `Deprecation` header and a `Sunset` header on the old one, and a migration note in `CHANGELOG.md`. While the UI and backend ship together (one host), the old version may be removed in the same release once the UI no longer uses it.

## 9. Testing the contract

- Contract tests check each endpoint and SSE event against the generated OpenAPI document and the Zod schemas.
- The security tests SEC-03 (CSRF and origin), SEC-05 (single-use approvals) and REL-01 (idempotency) run against this contract (threat model).
