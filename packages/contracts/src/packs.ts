import { z } from 'zod';

/** `GET /api/packs`: a capability pack with its tools and the user's choices (PLAN 6.3). */
export const PackResponse = z.object({
  name: z.string(),
  version: z.number().int(),
  description: z.string(),
  tools: z.array(
    z.object({ name: z.string(), actionClass: z.string(), structuredOnly: z.boolean() }),
  ),
  enabled: z.boolean(),
  /** Pre-approved by the user; the Permission Engine still decides per call (PLAN 9.1). */
  preApproved: z.boolean(),
});
export type PackResponse = z.infer<typeof PackResponse>;

/** `PUT /api/packs/{name}/state` for one profile. Pre-approval needs the pack on; turning it off clears it. */
export const PackStateRequest = z.object({
  profileId: z.uuid(),
  enabled: z.boolean(),
  preApproved: z.boolean(),
});
export type PackStateRequest = z.infer<typeof PackStateRequest>;
