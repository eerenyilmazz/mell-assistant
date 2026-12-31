import { createHash } from 'node:crypto';
import type { ApprovalResponse } from '@mell/contracts';
import { canonicalJson } from '../../tools/domain/tool-definition.js';

export const APPROVAL_TTL_MS = 5 * 60 * 1000;

export const sha256 = (value: unknown): string =>
  createHash('sha256').update(canonicalJson(value)).digest('hex');

/** Everything an approval is bound to (PLAN 9.4 table). */
export interface Binding {
  readonly toolDefinitionHash: string;
  readonly canonicalArgsHash: string;
  readonly scopeHash: string;
}

export interface NewApproval {
  readonly toolDefinitionId: string;
  readonly deviceId: string;
  readonly turnId?: string;
  readonly profileId?: string;
  readonly correlationId: string;
  readonly toolName: string;
  readonly actionClass: ApprovalResponse['actionClass'];
  readonly args: Record<string, unknown>;
  readonly resolvedScope: unknown;
  readonly reason: string;
  readonly tainted: boolean;
  readonly binding: Binding;
  readonly expiresAt: Date;
}

export type ConsumeResult =
  | { readonly kind: 'ok'; readonly toolName: string; readonly args: Record<string, unknown> }
  | { readonly kind: 'missing' }
  | { readonly kind: 'not-approved' }
  | { readonly kind: 'expired' }
  | { readonly kind: 'mismatch'; readonly fields: readonly (keyof Binding)[] };

export interface ApprovalRepository {
  create(input: NewApproval): Promise<ApprovalResponse>;
  pending(): Promise<ApprovalResponse[]>;
  /** pending -> approved | rejected, only before expiry. Undefined: not pending or expired. */
  decide(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse | undefined>;
  /**
   * Atomically moves approved -> consumed (single use), then compares the binding; a difference
   * moves it to 'mismatch'. A second consume of the same id never returns ok.
   */
  consume(id: string, current: Binding): Promise<ConsumeResult>;
  /** An approved, unexpired, not yet consumed approval: what it allows to run. */
  approved(id: string): Promise<
    | {
        toolName: string;
        args: Record<string, unknown>;
        tainted: boolean;
        profileId: string | null;
      }
    | undefined
  >;
  /** Marks pending approvals past their expiry; returns how many. */
  expire(): Promise<number>;
}

export const differences = (bound: Binding, current: Binding): (keyof Binding)[] =>
  (['toolDefinitionHash', 'canonicalArgsHash', 'scopeHash'] as const).filter(
    (k) => bound[k] !== current[k],
  );
