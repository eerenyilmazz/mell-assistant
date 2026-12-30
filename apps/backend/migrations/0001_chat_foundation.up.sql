-- Phase 1 tables of PLAN.md 13.1. Ids are UUID v7 (PostgreSQL 18 uuidv7()).
-- conversations.scope_id has no foreign key yet: memory_scopes arrives in Phase 2.

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  username text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE profiles (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name text NOT NULL,
  policy jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE TABLE personas (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  version int NOT NULL CHECK (version > 0),
  active boolean NOT NULL DEFAULT false,
  settings jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, version)
);
-- One active persona version per profile (PLAN 6.13).
CREATE UNIQUE INDEX personas_one_active ON personas (profile_id) WHERE active;

CREATE TABLE ai_providers (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  adapter text NOT NULL CHECK (adapter IN ('ollama', 'anthropic', 'openai', 'google', 'openai-compatible')),
  base_url text NOT NULL,
  key_ref text,
  cost_tier text NOT NULL CHECK (cost_tier IN ('free', 'paid')),
  data_tier text NOT NULL DEFAULT 'unknown' CHECK (data_tier IN ('local', 'no-train', 'may-train', 'unknown')),
  terms_checked_at date,
  monthly_cap numeric(12, 2) CHECK (monthly_cap >= 0),
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE ai_models (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  provider_id uuid NOT NULL REFERENCES ai_providers (id) ON DELETE CASCADE,
  name text NOT NULL,
  context_length int CHECK (context_length > 0),
  tools_supported boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT true,
  UNIQUE (provider_id, name)
);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  scope_id uuid,
  model_id uuid NOT NULL REFERENCES ai_models (id),
  title text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_profile ON conversations (profile_id, updated_at DESC);

CREATE TABLE turns (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  conversation_id uuid NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  persona_id uuid NOT NULL REFERENCES personas (id),
  correlation_id text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'completed', 'cancelled', 'failed', 'interrupted')),
  tainted boolean NOT NULL DEFAULT false,
  taint_sources jsonb NOT NULL DEFAULT '[]',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX turns_conversation ON turns (conversation_id, started_at);

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  turn_id uuid NOT NULL REFERENCES turns (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content text NOT NULL,
  tainted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_turn ON messages (turn_id, created_at);

CREATE TABLE model_usage_logs (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  turn_id uuid NOT NULL REFERENCES turns (id) ON DELETE CASCADE,
  model_id uuid NOT NULL REFERENCES ai_models (id),
  input_tokens int NOT NULL CHECK (input_tokens >= 0),
  output_tokens int NOT NULL CHECK (output_tokens >= 0),
  ttft_ms int CHECK (ttft_ms >= 0),
  total_ms int CHECK (total_ms >= 0),
  cost numeric(12, 6) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX model_usage_logs_turn ON model_usage_logs (turn_id);
