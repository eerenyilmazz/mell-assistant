import { z } from 'zod';

export const HealthResponse = z.object({ status: z.literal('UP') });
export type HealthResponse = z.infer<typeof HealthResponse>;

export const ReadyResponse = z.object({ status: z.literal('READY') });
export type ReadyResponse = z.infer<typeof ReadyResponse>;
