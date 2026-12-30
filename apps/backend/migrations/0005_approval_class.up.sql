-- The UI picks colour and friction by action class (PLAN 9.12); unknown rows get the strictest.
ALTER TABLE approval_requests
  ADD COLUMN action_class text NOT NULL DEFAULT 'Destructive'
  CHECK (action_class IN ('Read', 'Launch', 'Control', 'Write', 'Destructive', 'Delegate', 'External', 'Financial'));
