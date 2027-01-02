-- The new types do not exist before 0011; the entries stay, as plain facts.
UPDATE memory_entries SET memory_type = 'semantic' WHERE memory_type IN ('episodic', 'procedural');
ALTER TABLE memory_entries DROP CONSTRAINT memory_entries_memory_type_check;
ALTER TABLE memory_entries ADD CONSTRAINT memory_entries_memory_type_check
  CHECK (memory_type IN ('semantic', 'preference', 'project'));
