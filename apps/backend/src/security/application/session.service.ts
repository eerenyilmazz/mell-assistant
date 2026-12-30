import { Inject, Injectable } from '@nestjs/common';
import { ApiError } from '../../common/api-error.js';
import { LaunchTokenStore } from '../domain/launch-token.js';
import { SessionStore, type Session } from '../domain/session-store.js';

export const SESSION_COOKIE = 'mell_session';

function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(LaunchTokenStore) private readonly launch: LaunchTokenStore,
    @Inject(SessionStore) private readonly sessions: SessionStore,
  ) {}

  /** Trade the one-time launch token for a session. */
  exchange(launchToken: string): { id: string; csrfToken: string } {
    if (!this.launch.consume(launchToken)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Launch token invalid, expired or already used.');
    }
    return this.sessions.create();
  }

  /** The session behind a `Cookie` header, if it is valid. */
  authenticate(cookieHeader: string | undefined): (Session & { id: string }) | undefined {
    const id = cookieValue(cookieHeader, SESSION_COOKIE);
    const session = this.sessions.get(id);
    return id !== undefined && session !== undefined ? { ...session, id } : undefined;
  }

  verifyCsrf(session: Session, header: string | undefined): boolean {
    return SessionStore.csrfMatches(session, header);
  }

  end(id: string): void {
    this.sessions.delete(id);
  }
}
