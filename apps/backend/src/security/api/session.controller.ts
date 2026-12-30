import { Controller, Delete, HttpCode, Inject, Post, Body, Req, Res } from '@nestjs/common';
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
