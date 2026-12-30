import { z } from 'zod';

/** One content-free activity row: ids, classes, hashes and numbers only. */
export const ActivityResponse = z.object({
  id: z.uuid(),
  correlationId: z.string(),
  eventType: z.string(),
  payload: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string())]),
  ),
  createdAt: z.string(),
});
export type ActivityResponse = z.infer<typeof ActivityResponse>;
