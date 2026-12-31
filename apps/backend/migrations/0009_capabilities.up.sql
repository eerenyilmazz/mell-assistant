-- Capability packs (PLAN 6.3, Phase 3): one row per pack Mell ships. A pack starts disabled and
-- not pre-approved; only the user changes either. The manifest is kept as shipped, with its hash.
CREATE TABLE capabilities (
  name text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9-]{1,40}$'),
  version int NOT NULL CHECK (version > 0),
  manifest jsonb NOT NULL,
  manifest_hash text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  pre_approved boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Pre-approval needs the pack on; turning it off clears pre-approval (see the repository).
  CHECK (enabled OR NOT pre_approved)
);
