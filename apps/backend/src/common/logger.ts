import { pino, type Logger, type DestinationStream } from 'pino';

// Keys redacted at any depth (docs/operations/secrets.md, observability.md 2):
// secrets and content fields. Logs are content-free; log sizes and hashes instead.
const REDACTED_KEY =
  /authorization|cookie|api[-_]?key|token|password|secret|credential|message|content|prompt|text|body/i;

function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = REDACTED_KEY.test(key) ? '[Redacted]' : redact(v, seen);
  }
  return out;
}

export function createLogger(level: string, destination?: DestinationStream): Logger {
  const options = {
    level,
    base: { service: 'mell-backend' },
    formatters: { log: (obj: Record<string, unknown>) => redact(obj) as Record<string, unknown> },
  };
  return destination ? pino(options, destination) : pino(options);
}
