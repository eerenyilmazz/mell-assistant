import type { MemoryExportEntry } from '@mell/contracts';

const stateOf = (e: MemoryExportEntry): string =>
  e.supersededBy !== null ? 'superseded' : e.confirmed ? 'confirmed' : 'candidate';

/** Markdown export (PLAN 10.5): one section per scope, every entry with type, state and sources. */
export function toMarkdown(entries: readonly MemoryExportEntry[], exportedAt: string): string {
  const byScope = new Map<string, MemoryExportEntry[]>();
  for (const e of entries) {
    const key = e.scopeName ?? 'global';
    byScope.set(key, [...(byScope.get(key) ?? []), e]);
  }
  const lines = [
    `# Mell memory export`,
    '',
    `Exported ${exportedAt}. ${String(entries.length)} entries.`,
  ];
  for (const [scope, list] of [...byScope].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push('', `## ${scope}`, '');
    for (const e of list) {
      const flags = [e.memoryType, stateOf(e), e.sensitivity === 'sensitive' ? 'sensitive' : '']
        .concat(e.originTainted ? ['origin: tainted'] : [])
        .filter((f) => f !== '');
      const sources = e.sources.map((s) => `${s.type} ${s.createdAt}`).join('; ');
      // Content is the user's own text: keep it on one line so it cannot add headings.
      lines.push(`- ${e.content.replace(/\s+/g, ' ')} _(${flags.join(', ')}; source: ${sources})_`);
    }
  }
  return `${lines.join('\n')}\n`;
}
