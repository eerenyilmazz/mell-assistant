ALTER TABLE approval_requests DROP COLUMN profile_id;
ALTER TABLE capabilities
  ADD COLUMN enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN pre_approved boolean NOT NULL DEFAULT false,
  ADD CHECK (enabled OR NOT pre_approved);
UPDATE capabilities c SET enabled = pc.enabled, pre_approved = pc.pre_approved
  FROM profile_capabilities pc JOIN profiles p ON p.id = pc.profile_id AND p.name = 'personal'
 WHERE pc.pack_name = c.name;
DROP TABLE profile_capabilities;
