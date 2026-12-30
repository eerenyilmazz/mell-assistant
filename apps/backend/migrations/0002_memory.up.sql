-- Phase 2 memory (PLAN 10.7). The embedding column arrives with retrieval (P2-02), once the
-- model and dimension are fixed by spike S4; it will live on memory_entries so deletion stays atomic.

CREATE TABLE memory_scopes (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, name)
);

-- scope_id NULL is the global scope of the profile.
CREATE TABLE memory_entries (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  scope_id uuid REFERENCES memory_scopes (id) ON DELETE CASCADE,
  memory_type text NOT NULL CHECK (memory_type IN ('semantic', 'preference', 'project')),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 2000),
  content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('turkish', content)) STORED,
  sensitivity text NOT NULL DEFAULT 'normal' CHECK (sensitivity IN ('normal', 'sensitive')),
  is_confirmed boolean NOT NULL DEFAULT true,
  origin_tainted boolean NOT NULL DEFAULT false,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  -- The newer entry that replaced this one. Deleting the newer entry deletes its history too
  -- ("forget" removes the entry and all superseded versions, data-lifecycle.md 2).
  superseded_by uuid REFERENCES memory_entries (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memory_entries_scope ON memory_entries (profile_id, scope_id);
CREATE INDEX memory_entries_tsv ON memory_entries USING gin (content_tsv);

CREATE TABLE memory_sources (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  memory_entry_id uuid NOT NULL REFERENCES memory_entries (id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('manual', 'message', 'import')),
  source_ref text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE conversations
  ADD CONSTRAINT conversations_scope_fk FOREIGN KEY (scope_id) REFERENCES memory_scopes (id) ON DELETE SET NULL;
