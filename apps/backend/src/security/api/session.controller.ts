import { Controller, Delete, Get, HttpCode, Inject, Post, Body, Req, Res } from '@nestjs/common';
import { SessionCreateRequest, type SessionCreateResponse } from '@mell/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ApiError } from '../../common/api-error.js';
import { SESSION_COOKIE, SessionService } from '../application/session.service.js';
import { Public } from './public.decorator.js';

const COOKIE_ATTRS = 'HttpOnly; SameSite=Strict; Path=/api';

@Controller('api/session')
export class SessionController {
  constructor(@Inject(SessionService) private readonly sessions: SessionService) {}

  @Public()
  @Post()
  create(
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): SessionCreateResponse {
    const parsed = SessionCreateRequest.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(
        400,
        'VALIDATION_FAILED',
        'Request body is invalid.',
        parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      );
    }
    const { id, csrfToken } = this.sessions.exchange(parsed.data.launchToken);
    void reply.header('set-cookie', `${SESSION_COOKIE}=${id}; ${COOKIE_ATTRS}; Max-Age=43200`);
    return { csrfToken };
  }

  /**
   * Lets a reloaded page pick its session back up: the launch token is single use, so without
   * this a reload would lock the user out. Needs the cookie; the origin check (guard) keeps other
   * sites from reading the CSRF token.
   */
  @Get()
  current(@Req() req: FastifyRequest): SessionCreateResponse {
    const session = this.sessions.authenticate(req.headers.cookie);
    if (session === undefined) throw new ApiError(401, 'UNAUTHENTICATED', 'No valid session.');
    return { csrfToken: session.csrfToken };
  }

  @Delete()
  @HttpCode(204)
  end(
    @Req() req: FastifyRequest & { sessionId?: string },
    @Res({ passthrough: true }) reply: FastifyReply,
  ): void {
    if (req.sessionId !== undefined) this.sessions.end(req.sessionId);
    void reply.header('set-cookie', `${SESSION_COOKIE}=; ${COOKIE_ATTRS}; Max-Age=0`);
  }
}
