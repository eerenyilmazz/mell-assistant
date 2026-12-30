-- Approvals bound to a fingerprint (PLAN 9.4, ADR 0010). Single use: consumed atomically
-- when execution starts; any difference at execution sets status 'mismatch'.
CREATE TABLE approval_requests (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  turn_id uuid REFERENCES turns (id) ON DELETE CASCADE,
  tool_definition_id uuid NOT NULL REFERENCES tool_definitions (id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  correlation_id text NOT NULL,
  tool_name text NOT NULL,
  -- Shown to the user exactly as bound; content-free activity rows reference this id only.
  args jsonb NOT NULL,
  resolved_scope jsonb NOT NULL,
  reason text NOT NULL,
  tainted boolean NOT NULL,
  tool_definition_hash text NOT NULL,
  canonical_args_hash text NOT NULL,
  scope_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'consumed', 'mismatch')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  decided_at timestamptz,
  consumed_at timestamptz
);
CREATE INDEX approval_requests_pending ON approval_requests (status, expires_at);
