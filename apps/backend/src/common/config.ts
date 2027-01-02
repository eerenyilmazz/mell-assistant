import { z } from 'zod';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

const origin = z.string().refine((o) => {
  try {
    return new URL(o).origin === o;
  } catch {
    return false;
  }
}, 'must be an origin such as http://localhost:5173');

const schema = z.object({
  MELL_HOST: z
    .string()
    .default('127.0.0.1')
    .refine((h) => LOOPBACK.has(h), 'MELL_HOST must be a loopback address (PLAN.md 12.1)'),
  MELL_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** Connection string; the password belongs in the secret store, not here (docs/operations/secrets.md). */
  MELL_DATABASE_URL: z.string().min(1),
  /** The local Ollama the first-run provider points at. */
  MELL_OLLAMA_URL: z.url().default('http://127.0.0.1:11434'),
  MELL_LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  /** Local embedding model for memory retrieval (spike S4); 'off' keeps full-text only. */
  MELL_EMBED_MODEL: z.string().min(1).default('bge-m3'),
  /** Local Ollama model that proposes memory candidates (P4-10); 'off' proposes nothing. */
  MELL_MEMORY_MODEL: z.string().min(1).default('off'),
  /** Local voice service (apps/voice); voice is off without a token file. */
  MELL_VOICE_URL: z.url().default('http://127.0.0.1:7701'),
  MELL_VOICE_TOKEN_FILE: z.string().min(1).optional(),
  /** Built UI to serve from the backend itself (ADR 0030); the desktop shell sets it. */
  MELL_UI_DIR: z.string().min(1).optional(),
  /** Comma-separated UI origins allowed to call the API. */
  MELL_UI_ORIGINS: z
    .string()
    .default('http://127.0.0.1:5173,http://localhost:5173')
    .transform((s) => s.split(',').map((o) => o.trim()))
    .pipe(z.array(origin).min(1)),
});

export interface AppConfig {
  host: string;
  port: number;
  databaseUrl: string;
  ollamaUrl: string;
  logLevel: 'error' | 'warn' | 'info' | 'debug';
  embedModel: string | null;
  memoryModel: string | null;
  voice: { url: string; tokenFile: string } | null;
  uiDir: string | null;
  uiOrigins: string[];
}

/** Fails closed: an invalid value, including a non-loopback host, throws at startup. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.parse(env);
  return {
    host: parsed.MELL_HOST,
    port: parsed.MELL_PORT,
    databaseUrl: parsed.MELL_DATABASE_URL,
    ollamaUrl: parsed.MELL_OLLAMA_URL,
    logLevel: parsed.MELL_LOG_LEVEL,
    embedModel: parsed.MELL_EMBED_MODEL === 'off' ? null : parsed.MELL_EMBED_MODEL,
    memoryModel: parsed.MELL_MEMORY_MODEL === 'off' ? null : parsed.MELL_MEMORY_MODEL,
    voice:
      parsed.MELL_VOICE_TOKEN_FILE === undefined
        ? null
        : { url: parsed.MELL_VOICE_URL, tokenFile: parsed.MELL_VOICE_TOKEN_FILE },
    uiDir: parsed.MELL_UI_DIR ?? null,
    // A UI served by the backend has the backend's own origin.
    uiOrigins:
      parsed.MELL_UI_DIR === undefined
        ? parsed.MELL_UI_ORIGINS
        : [
            ...parsed.MELL_UI_ORIGINS,
            `http://127.0.0.1:${String(parsed.MELL_PORT)}`,
            `http://localhost:${String(parsed.MELL_PORT)}`,
          ],
  };
}
