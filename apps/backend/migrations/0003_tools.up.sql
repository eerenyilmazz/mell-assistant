-- Phase 2 devices and pinned MCP tool definitions (PLAN 9.6, 13.1). capability_id arrives with
-- capability packs (Phase 3); the device MCP server is the only first-party server in v0.1.

CREATE TABLE devices (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name text NOT NULL,
  platform text NOT NULL DEFAULT 'linux' CHECK (platform IN ('linux')),
  connection text NOT NULL DEFAULT 'stdio' CHECK (connection IN ('stdio', 'connector')),
  credential_fingerprint text,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (user_id, name)
);

-- definition_hash is the approved hash. A changed definition is kept in pending_* and the tool
-- is disabled until the user approves exactly that pending hash (rug-pull protection, SEC-06).
CREATE TABLE tool_definitions (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  name text NOT NULL,
  definition_hash text,
  definition jsonb,
  pending_hash text NOT NULL,
  pending_definition jsonb NOT NULL,
  structured_only boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disabled', 'revoked')),
  approved_at timestamptz,
  UNIQUE (device_id, name)
);
