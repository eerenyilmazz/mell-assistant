import { randomBytes, timingSafeEqual } from 'node:crypto';

export interface Session {
  readonly csrfToken: string;
  readonly expiresAt: number;
}

const MAX_SESSIONS = 8;

/** In-memory sessions: a restart ends them, which is acceptable for a local single-user backend. */
export class SessionStore {
  private readonly sessions = new Map<string, Session>();

  constructor(
    private readonly ttlMs = 12 * 60 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  create(): { id: string; csrfToken: string } {
    const id = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    this.sessions.set(id, { csrfToken, expiresAt: this.now() + this.ttlMs });
    // Bounded memory: drop the oldest sessions beyond the cap (Map keeps insertion order).
    for (const oldest of this.sessions.keys()) {
      if (this.sessions.size <= MAX_SESSIONS) break;
      this.sessions.delete(oldest);
    }
    return { id, csrfToken };
  }

  get(id: string | undefined): Session | undefined {
    if (id === undefined) return undefined;
    const session = this.sessions.get(id);
    if (session === undefined) return undefined;
    if (this.now() > session.expiresAt) {
      this.sessions.delete(id);
      return undefined;
    }
    return session;
  }

  delete(id: string): void {
    this.sessions.delete(id);
  }

  static csrfMatches(session: Session, candidate: string | undefined): boolean {
    if (candidate === undefined) return false;
    const a = Buffer.from(session.csrfToken);
    const b = Buffer.from(candidate);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
