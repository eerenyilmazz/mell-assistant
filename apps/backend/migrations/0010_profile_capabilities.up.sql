-- Packs per profile (ADR 0019): each profile turns packs on and pre-approves them on its own.
CREATE TABLE profile_capabilities (
  profile_id uuid NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  pack_name text NOT NULL REFERENCES capabilities (name) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  pre_approved boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, pack_name),
  CHECK (enabled OR NOT pre_approved)
);

-- Choices made so far were made in the only profile there was: personal.
INSERT INTO profile_capabilities (profile_id, pack_name, enabled, pre_approved)
SELECT p.id, c.name, c.enabled, c.pre_approved
  FROM capabilities c JOIN profiles p ON p.name = 'personal'
 WHERE c.enabled;

ALTER TABLE capabilities DROP COLUMN pre_approved, DROP COLUMN enabled;

-- An approval runs under the policies of the profile it was asked in.
ALTER TABLE approval_requests ADD COLUMN profile_id uuid REFERENCES profiles (id) ON DELETE CASCADE;
