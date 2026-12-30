-- Content-free, append-only activity log (PLAN 13.1, observability.md). Payloads hold ids,
-- classes, hashes and numbers only; the application validates that before insert.
CREATE TABLE activity_logs (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  correlation_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type ~ '^[a-z]+(\.[a-z_]+)+$'),
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_logs_time ON activity_logs (created_at DESC, id DESC);

-- Append-only: no update ever; delete only past the 13-month retention (data-lifecycle.md 1).
CREATE FUNCTION activity_logs_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'activity_logs is append-only';
  END IF;
  IF OLD.created_at > now() - interval '13 months' THEN
    RAISE EXCEPTION 'activity_logs rows are kept for 13 months';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER activity_logs_append_only BEFORE UPDATE OR DELETE ON activity_logs
  FOR EACH ROW EXECUTE FUNCTION activity_logs_append_only();
