import { z } from 'zod';

/** Exchange the one-time launch token for a session cookie (docs/api/conventions.md section 1). */
export const SessionCreateRequest = z.object({ launchToken: z.string().min(1).max(256) });
export type SessionCreateRequest = z.infer<typeof SessionCreateRequest>;

/** The session id travels only in the HttpOnly cookie; the CSRF token goes in `X-CSRF-Token`. */
export const SessionCreateResponse = z.object({ csrfToken: z.string() });
export type SessionCreateResponse = z.infer<typeof SessionCreateResponse>;
