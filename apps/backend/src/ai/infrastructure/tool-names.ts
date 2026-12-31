/**
 * Cloud APIs accept tool names matching ^[a-zA-Z0-9_-]+$, so "filesystem.list" goes on the wire as
 * "filesystem__list" and comes back mapped to the pinned name. Mell's own names never contain "__".
 */
export const toWireName = (name: string): string => name.replace(/\./g, '__');
export const fromWireName = (name: string): string => name.replace(/__/g, '.');
