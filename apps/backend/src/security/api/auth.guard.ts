import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ApiError } from '../../common/api-error.js';
import { SessionService } from '../application/session.service.js';
import { originAllowed, type OriginPolicy } from '../domain/origin-policy.js';
import { IS_PUBLIC } from './public.decorator.js';
import { ORIGIN_POLICY } from '../tokens.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Order: origin and host, then session, then CSRF. Runs on every route. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(ORIGIN_POLICY) private readonly policy: OriginPolicy,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<FastifyRequest>();

    if (
      !originAllowed(this.policy, {
        method: req.method,
        host: req.headers.host,
        origin: req.headers.origin,
      })
    ) {
      throw new ApiError(403, 'ORIGIN_REJECTED', 'Request from an unexpected host or origin.');
    }

    if (
      this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      return true;
    }

    const session = this.sessions.authenticate(req.headers.cookie);
    if (session === undefined) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'No valid session.');
    }

    if (!SAFE_METHODS.has(req.method)) {
      const header = req.headers['x-csrf-token'];
      if (typeof header !== 'string' || !this.sessions.verifyCsrf(session, header)) {
        throw new ApiError(403, 'CSRF_INVALID', 'Missing or invalid CSRF token.');
      }
    }
    // Controllers read the session id from the request when they need it.
    (req as FastifyRequest & { sessionId?: string }).sessionId = session.id;
    return true;
  }
}
