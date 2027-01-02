-- Phase 4 memory types (PLAN 10.1): dated events and how the user does things.
ALTER TABLE memory_entries DROP CONSTRAINT memory_entries_memory_type_check;
ALTER TABLE memory_entries ADD CONSTRAINT memory_entries_memory_type_check
  CHECK (memory_type IN ('semantic', 'preference', 'project', 'episodic', 'procedural'));
