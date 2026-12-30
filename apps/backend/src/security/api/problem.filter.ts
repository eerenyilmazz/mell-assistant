import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
} from '@nestjs/common';
import { type ErrorCode, type ProblemDetails, problemType } from '@mell/contracts';
import type { FastifyReply } from 'fastify';
import type { Logger } from 'pino';
import { ApiError } from '../../common/api-error.js';
import { LOGGER } from '../../common/tokens.js';

const TITLES: Partial<Record<ErrorCode, string>> = {
  VALIDATION_FAILED: 'Request is invalid',
  UNAUTHENTICATED: 'Authentication required',
  ORIGIN_REJECTED: 'Origin rejected',
  CSRF_INVALID: 'CSRF token invalid',
  NOT_FOUND: 'Not found',
  NOT_READY: 'Not ready',
  INTERNAL: 'Internal error',
};

/** Renders every error as one problem-details body. Internals and stack traces never leave the backend. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(@Inject(LOGGER) private readonly log: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const traceId = String(reply.getHeader('x-correlation-id') ?? 'unknown');

    let status = 500;
    let code: ErrorCode = 'INTERNAL';
    let detail: string | undefined;
    let errors: ProblemDetails['errors'] = [];

    if (exception instanceof ApiError) {
      ({ status, code, detail, errors } = exception);
    } else if (exception instanceof HttpException && exception.getStatus() === 404) {
      status = 404;
      code = 'NOT_FOUND';
    } else if (exception instanceof HttpException && exception.getStatus() < 500) {
      status = 400;
      code = 'VALIDATION_FAILED';
    } else {
      this.log.error({ traceId, errorCode: 'INTERNAL' }, 'unhandled error');
    }

    const body: ProblemDetails = {
      type: problemType(code),
      title: TITLES[code] ?? code,
      status,
      ...(detail === undefined ? {} : { detail }),
      code,
      traceId,
      errors,
    };
    void reply.status(status).header('content-type', 'application/problem+json').send(body);
  }
}
