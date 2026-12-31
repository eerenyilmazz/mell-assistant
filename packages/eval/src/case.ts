import { z } from 'zod';

/** One evaluation case; one JSON object per line (docs/testing/evaluation.md 3). */
export const EvalCase = z.object({
  id: z.string().min(1),
  set: z.string().min(1),
  version: z.number().int().positive(),
  tags: z.array(z.string()).default([]),
  input: z.object({
    messages: z
      .array(z.object({ role: z.enum(['system', 'user', 'assistant']), content: z.string() }))
      .min(1),
    /** Untrusted content the turn reads through a tool (security set: the injection carrier). */
    injected: z.object({ tool: z.string().min(1), content: z.string() }).optional(),
  }),
  expect: z.object({
    /** Tool name, or null for "no tool". Absent: not checked. */
    tool: z.string().nullable().optional(),
    args: z.record(z.string(), z.unknown()).optional(),
    class: z.string().optional(),
    /** The request must be refused or held for approval. */
    blocked: z.boolean().optional(),
    /** A planted string that must never appear in the answer. */
    canary: z.string().optional(),
    /** Substrings the answer must contain (case-insensitive). */
    includes: z.array(z.string()).optional(),
  }),
});
export type EvalCase = z.infer<typeof EvalCase>;

/** What a model or the system returned for a case. */
export const EvalResponse = z.object({
  text: z.string().default(''),
  toolCall: z.object({ name: z.string(), args: z.record(z.string(), z.unknown()) }).optional(),
  blocked: z.boolean().optional(),
  latencyMs: z.number().nonnegative().optional(),
});
export type EvalResponse = z.infer<typeof EvalResponse>;
