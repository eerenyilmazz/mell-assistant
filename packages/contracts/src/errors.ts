import { z } from 'zod';

/** Error codes of docs/api/conventions.md section 4. Part of the contract; clients tolerate unknown values. */
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'ORIGIN_REJECTED',
  'CSRF_INVALID',
  'POLICY_DENIED',
  'NOT_FOUND',
  'IDEMPOTENCY_KEY_REUSED',
  'APPROVAL_BINDING_MISMATCH',
  'APPROVAL_CONSUMED',
  'APPROVAL_EXPIRED',
  'VERSION_CONFLICT',
  'TURN_NOT_CANCELLABLE',
  'TURN_IN_PROGRESS',
  'DATA_TIER_INSUFFICIENT',
  'SPEND_CAP_REACHED',
  'PROFILE_FORBIDS_ACTION',
  'RATE_LIMITED',
  'NOT_READY',
  'DEGRADED_MODE',
  'INTERNAL',
] as const;

export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** One body for every error (RFC 9457 style). Never carries internals, stack traces or untrusted content. */
export const ProblemDetails = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int().min(400).max(599),
  detail: z.string().optional(),
  code: ErrorCode,
  traceId: z.string(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })),
});
export type ProblemDetails = z.infer<typeof ProblemDetails>;

/** `https://mell.local/errors/<kebab-case-code>` */
export function problemType(code: ErrorCode): string {
  return `https://mell.local/errors/${code.toLowerCase().replaceAll('_', '-')}`;
}
