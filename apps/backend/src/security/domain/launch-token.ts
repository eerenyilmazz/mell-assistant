import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

/** One launch token at a time: random, short-lived, single use. Only its hash is kept. */
export class LaunchTokenStore {
  private hash: Buffer | null = null;
  private expiresAt = 0;

  constructor(
    private readonly ttlMs = 5 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  issue(): string {
    const token = randomBytes(32).toString('base64url');
    this.hash = sha256(token);
    this.expiresAt = this.now() + this.ttlMs;
    return token;
  }

  /** True once for the issued token; every later call fails. */
  consume(candidate: string): boolean {
    if (this.hash === null || this.now() > this.expiresAt) return false;
    const ok = timingSafeEqual(sha256(candidate), this.hash);
    if (ok) this.hash = null;
    return ok;
  }
}
