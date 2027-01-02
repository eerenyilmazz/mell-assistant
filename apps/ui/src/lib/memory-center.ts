import type { MemoryEntryResponse, MemoryScopeResponse, MemoryType } from '@mell/contracts';

export type Tab = 'current' | 'candidate' | 'superseded';

/** What the user can choose when adding an entry by hand (PLAN 10.1). */
export const MEMORY_TYPES: readonly MemoryType[] = [
  'semantic',
  'preference',
  'project',
  'episodic',
  'procedural',
];

/** Scope id or null for global; `undefined` means every scope. */
export type ScopeFilter = string | null | undefined;

export const scopeName = (scopes: readonly MemoryScopeResponse[], id: string | null): string =>
  id === null ? 'global' : (scopes.find((s) => s.id === id)?.name ?? 'unknown scope');

/** Entry counts per scope for the sidebar (PLAN 10.4 rule 7: capacity is visible). */
export function countsByScope(entries: readonly MemoryEntryResponse[]): Map<string | null, number> {
  const counts = new Map<string | null, number>();
  for (const e of entries) counts.set(e.scopeId, (counts.get(e.scopeId) ?? 0) + 1);
  return counts;
}

export const inScope = (entries: readonly MemoryEntryResponse[], scope: ScopeFilter) =>
  scope === undefined ? [...entries] : entries.filter((e) => e.scopeId === scope);

/** J3: the confirmation says what goes and that backups keep it for up to about three months. */
export const deleteWarning = (e: Pick<MemoryEntryResponse, 'content'>): string =>
  `Delete "${e.content}" and all its earlier versions? Local backups lose it within about three months.`;

/** Triggers a browser download of exported text. */
export function download(filename: string, mediaType: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mediaType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
