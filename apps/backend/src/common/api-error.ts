import type { ErrorCode } from '@mell/contracts';

/** A failure with a documented error code (docs/api/conventions.md section 4). Rendered by ProblemFilter. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly detail?: string,
    readonly errors: { field: string; message: string }[] = [],
  ) {
    super(code);
  }
}
