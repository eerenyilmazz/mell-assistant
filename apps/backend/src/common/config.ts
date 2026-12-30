import { z } from 'zod';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

const schema = z.object({
  MELL_HOST: z
    .string()
    .default('127.0.0.1')
    .refine((h) => LOOPBACK.has(h), 'MELL_HOST must be a loopback address (PLAN.md 12.1)'),
  MELL_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MELL_LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
});

export interface AppConfig {
  host: string;
  port: number;
  logLevel: 'error' | 'warn' | 'info' | 'debug';
}

/** Fails closed: an invalid value, including a non-loopback host, throws at startup. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.parse(env);
  return { host: parsed.MELL_HOST, port: parsed.MELL_PORT, logLevel: parsed.MELL_LOG_LEVEL };
}
