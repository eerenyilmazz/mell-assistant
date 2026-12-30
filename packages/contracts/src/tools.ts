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

/** Approves exactly the definition the user saw: the hash must still be the pending one. */
export const DefinitionApprovalRequest = z.object({ hash: z.string().regex(/^[0-9a-f]{64}$/) });
export type DefinitionApprovalRequest = z.infer<typeof DefinitionApprovalRequest>;
