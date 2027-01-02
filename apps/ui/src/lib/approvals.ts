import type { ApprovalResponse } from '@mell/contracts';

type ActionClass = ApprovalResponse['actionClass'];

/** PLAN 9.12: friction scales with risk. */
export type Friction = 'click' | 'typed';

export const frictionOf = (c: ActionClass): Friction =>
  c === 'Destructive' || c === 'Financial' ? 'typed' : 'click';

/** Classes that always get their own approval and never an "always allow". */
export const isRisky = (c: ActionClass): boolean =>
  c === 'Destructive' || c === 'Financial' || c === 'External' || c === 'Delegate';

/** What the user must type to confirm a typed-friction approval: the tool name, exactly. */
export const confirmPhrase = (a: Pick<ApprovalResponse, 'toolName'>): string => a.toolName;

export const canConfirm = (a: ApprovalResponse, typed: string): boolean =>
  frictionOf(a.actionClass) === 'click' || typed.trim() === confirmPhrase(a);

/** A file write as its target says it (P4-08): what the dialog shows instead of raw JSON. */
export interface FileChange {
  readonly path: string;
  readonly change: 'create' | 'replace';
  readonly content: string;
  readonly removed: string;
  readonly removedLines: number;
}

/** Undefined for anything that is not a complete file write; the dialog then shows the JSON. */
export function fileChange(
  a: Pick<ApprovalResponse, 'args' | 'resolvedScope'>,
): FileChange | undefined {
  const t = a.resolvedScope as Partial<Record<keyof FileChange, unknown>> | null | undefined;
  const content = a.args['content'];
  if (typeof t !== 'object' || t === null || typeof content !== 'string') return undefined;
  const { path, change, removed, removedLines } = t;
  if (typeof path !== 'string' || (change !== 'create' && change !== 'replace')) return undefined;
  if (typeof removed !== 'string' || typeof removedLines !== 'number') return undefined;
  return { path, change, content, removed, removedLines };
}

/** The concrete targets as a list of lines; the dialog is built from the binding, never model text. */
export function scopeLines(scope: unknown): string[] {
  if (Array.isArray(scope))
    return scope.map((s) => (typeof s === 'string' ? s : JSON.stringify(s)));
  if (scope === null || scope === undefined) return [];
  return [JSON.stringify(scope)];
}

export const secondsLeft = (expiresAt: string, now = Date.now()): number =>
  Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));

const FAST_MS = 2000;

/**
 * PLAN 9.12 "measured locally": when risky approvals are approved in under two seconds, say so
 * once and suggest narrowing pre-approvals. Returns true when the notice should be shown now.
 */
export class DecisionMeter {
  private fast = 0;
  private noticed = false;

  record(
    c: ActionClass,
    decision: 'approve' | 'reject',
    shownAt: number,
    decidedAt: number,
  ): boolean {
    if (decision !== 'approve' || !isRisky(c) || decidedAt - shownAt >= FAST_MS) return false;
    this.fast += 1;
    if (this.noticed || this.fast < 3) return false;
    this.noticed = true;
    return true;
  }
}
