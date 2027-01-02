import { z } from 'zod';
import {
  ACTION_CLASSES,
  TOOL_POLICIES,
  type ToolPolicy,
} from '../../policy/domain/permission-engine.js';

/**
 * A capability pack (PLAN 6.3, 9.1): a named group of tools with a reviewed action class each.
 * The manifest ships with Mell's code; the user turns a pack on and may pre-approve it.
 */
export const PackManifest = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/),
  version: z.number().int().positive(),
  description: z.string().min(1).max(300),
  tools: z
    .array(
      z.object({
        name: z.string().regex(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
        // SEC-12: an unknown class is a validation error, so the tool is never registered.
        actionClass: z.enum(ACTION_CLASSES),
        structuredOnly: z.boolean(),
        freeTextArgs: z.array(z.string()).optional(),
        boundTarget: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(50),
});
export type PackManifest = z.infer<typeof PackManifest>;

export interface PackState {
  readonly manifest: PackManifest;
  readonly enabled: boolean;
  /** The user pre-approved the pack; the Permission Engine still limits what that allows (9.1). */
  readonly preApproved: boolean;
}

/**
 * The policies in force: the core device tools plus the tools of enabled packs. A disabled pack's
 * tools have no policy, so the engine blocks them as unregistered at once (default deny).
 */
export function policiesOf(packs: readonly PackState[]): Record<string, ToolPolicy> {
  const out: Record<string, ToolPolicy> = { ...TOOL_POLICIES };
  for (const p of packs) {
    if (!p.enabled) continue;
    for (const t of p.manifest.tools) {
      // A pack cannot redefine a core tool or another pack's tool.
      if (out[t.name] !== undefined) continue;
      out[t.name] = {
        actionClass: t.actionClass,
        structuredOnly: t.structuredOnly,
        ...(t.freeTextArgs === undefined ? {} : { freeTextArgs: t.freeTextArgs }),
        ...(t.boundTarget === undefined ? {} : { boundTarget: t.boundTarget }),
      };
    }
  }
  return out;
}

/** Tools of enabled, pre-approved packs. */
export function preApprovedOf(packs: readonly PackState[]): Set<string> {
  return new Set(
    packs
      .filter((p) => p.enabled && p.preApproved)
      .flatMap((p) => p.manifest.tools.map((t) => t.name)),
  );
}

/** Rejects a manifest that would take a tool name already in use (core or another pack). */
export function conflicts(manifest: PackManifest, others: readonly PackManifest[]): string[] {
  const taken = new Set([
    ...Object.keys(TOOL_POLICIES),
    ...others.filter((o) => o.name !== manifest.name).flatMap((o) => o.tools.map((t) => t.name)),
  ]);
  return manifest.tools.map((t) => t.name).filter((n) => taken.has(n));
}
