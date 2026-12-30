import { z } from 'zod';

/** A pending action as the user sees it: the exact tool, arguments and resolved targets. */
export const ApprovalResponse = z.object({
  id: z.uuid(),
  toolName: z.string(),
  actionClass: z.enum([
    'Read',
    'Launch',
    'Control',
    'Write',
    'Destructive',
    'Delegate',
    'External',
    'Financial',
  ]),
  args: z.record(z.string(), z.unknown()),
  resolvedScope: z.unknown(),
  reason: z.string(),
  tainted: z.boolean(),
  status: z.enum(['pending', 'approved', 'rejected', 'expired', 'consumed', 'mismatch']),
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type ApprovalResponse = z.infer<typeof ApprovalResponse>;

export const ApprovalDecisionRequest = z.object({ decision: z.enum(['approve', 'reject']) });
export type ApprovalDecisionRequest = z.infer<typeof ApprovalDecisionRequest>;
