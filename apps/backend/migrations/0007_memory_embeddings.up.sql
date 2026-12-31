-- Vector retrieval for memory (PLAN 10.9, spike S4). One embedding per entry and model; it is
-- deleted with its entry, so forgetting removes it too (data-lifecycle.md 1).
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE memory_embeddings (
  entry_id uuid PRIMARY KEY REFERENCES memory_entries (id) ON DELETE CASCADE,
  model text NOT NULL,
  -- bge-m3 (preliminary S4 choice); another dimension needs a new migration.
  embedding vector(1024) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memory_embeddings_hnsw ON memory_embeddings USING hnsw (embedding vector_cosine_ops);
