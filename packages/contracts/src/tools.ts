import { z } from 'zod';

/** A pinned MCP tool. `pendingDefinition` is what the user reviews before approving. */
export const ToolResponse = z.object({
  id: z.uuid(),
  deviceId: z.uuid(),
  name: z.string(),
  status: z.enum(['pending', 'active', 'disabled', 'revoked']),
  approvedHash: z.string().nullable(),
  pendingHash: z.string(),
  pendingDefinition: z.record(z.string(), z.unknown()),
  approvedAt: z.string().nullable(),
});
export type ToolResponse = z.infer<typeof ToolResponse>;

/** `POST /api/approvals/{id}/execution`: the approved call ran once, or needs a new approval. */
export const ApprovedCallResponse = z.discriminatedUnion('status', [
  z.object({
    status: z.enum(['ok', 'refused']),
    tool: z.string(),
    content: z.string(),
    /** The result is untrusted content (PLAN 9.3). */
    tainted: z.boolean(),
  }),
  z.object({
    status: z.literal('approval_required'),
    tool: z.string(),
    approvalId: z.uuid(),
    /** What changed since the approval (PLAN 9.4). */
    changed: z.array(z.string()),
  }),
]);
export type ApprovedCallResponse = z.infer<typeof ApprovedCallResponse>;

/** `GET /api/tools/status`: the tool servers as one; `restarting` while any is (PLAN 15, Phase 3 exit). */
export const ToolServerStatusResponse = z.object({
  state: z.enum(['up', 'restarting', 'none']),
  restarts: z.number().int(),
  since: z.string().nullable(),
});
export type ToolServerStatusResponse = z.infer<typeof ToolServerStatusResponse>;

/** Approves exactly the definition the user saw: the hash must still be the pending one. */
export const DefinitionApprovalRequest = z.object({ hash: z.string().regex(/^[0-9a-f]{64}$/) });
export type DefinitionApprovalRequest = z.infer<typeof DefinitionApprovalRequest>;
