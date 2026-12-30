import { ApiError } from './api-error.js';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every POST carries `Idempotency-Key`, a UUID (docs/api/conventions.md section 6). */
export function requireIdempotencyKey(value: string | undefined): string {
  if (value === undefined || !UUID.test(value)) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Idempotency-Key must be a UUID.', [
      { field: 'Idempotency-Key', message: 'required UUID' },
    ]);
  }
  return value;
}

/** Parses a request body with a Zod schema; failure is a 400 with field errors. */
export function parseBody<T>(
  schema: {
    safeParse(
      v: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
  },
  body: unknown,
): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  throw new ApiError(
    400,
    'VALIDATION_FAILED',
    'Request body is invalid.',
    parsed.error.issues.map((i) => ({ field: i.path.map(String).join('.'), message: i.message })),
  );
}
