import type { ToolServerStatusResponse } from '@mell/contracts';
import type { ToolServer } from './tool-catalog.js';

/**
 * The health of several servers as one: `restarting` while any of them is, with the restarts of
 * all. `since` is the latest change among the servers in the state shown.
 */
export function combinedStatus(
  servers: readonly ToolServer[],
): ToolServerStatusResponse | undefined {
  const all = servers.flatMap((s) => s.status?.() ?? []);
  if (all.length === 0) return undefined;
  const state = all.some((s) => s.state === 'restarting') ? 'restarting' : 'up';
  const since = all
    .filter((s) => s.state === state)
    .flatMap((s) => s.since ?? [])
    .sort()
    .at(-1);
  return { state, restarts: all.reduce((n, s) => n + s.restarts, 0), since: since ?? null };
}
