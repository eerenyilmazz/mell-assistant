import { MemoryType } from '@mell/contracts';
import { z } from 'zod';
import { isPolicyLike } from './memory.js';

/** Most facts one message may propose; more would flood the review queue (ADR 0024). */
export const MAX_PER_MESSAGE = 3;
const MIN_MESSAGE_CHARS = 12;
const MAX_MESSAGE_CHARS = 4_000;
const MIN_QUOTE_CHARS = 8;

const Proposed = z.object({
  type: MemoryType,
  fact: z.string().trim().min(3).max(300),
  quote: z.string(),
  // Unsure counts as sensitive: a sensitive entry never goes to a cloud provider (PLAN 10.6).
  sensitive: z.boolean().default(true),
});

export interface Candidate {
  readonly type: MemoryType;
  readonly fact: string;
  readonly sensitive: boolean;
}

/** Passwords, keys and long numbers (cards, national ids) are never proposed as memory. */
const SECRET_LIKE: readonly RegExp[] = [
  /(şifre|parola)(m|n|si)|\b(my|his|her|user's) (password|passphrase|pin|secret|token|api key)\b/i,
  /(şifre|parola|password|passphrase|pin|secret|token|api[ _-]?key)\s*[:=]/i,
  /\d(?:[ -]?\d){10,}/,
  /(?=[^\s]*\d)(?=[^\s]*[a-z])[^\s]{24,}/i,
];

const plain = (text: string): string =>
  text
    .toLocaleLowerCase('tr')
    .replace(/[\s\p{P}]+/gu, ' ')
    .trim();

/** Too short to hold a fact, or too long to be one the user typed about himself. */
export const worthReading = (message: string): boolean => {
  const length = message.trim().length;
  return length >= MIN_MESSAGE_CHARS && length <= MAX_MESSAGE_CHARS;
};

const jsonArray = (output: string): unknown[] => {
  const start = output.indexOf('[');
  const end = output.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const value: unknown = JSON.parse(output.slice(start, end + 1));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

/**
 * The model's output is untrusted. A fact is kept only when its quote stands in the user's own
 * message, so an invented fact has nothing to stand on; instructions about Mell itself and
 * secrets are dropped (PLAN 10.3).
 */
export function parseCandidates(output: string, message: string): Candidate[] {
  const said = plain(message);
  const kept = new Map<string, Candidate>();
  for (const item of jsonArray(output)) {
    const parsed = Proposed.safeParse(item);
    if (!parsed.success) continue;
    const { type, fact, quote, sensitive } = parsed.data;
    const evidence = plain(quote);
    if (evidence.length < MIN_QUOTE_CHARS || !said.includes(evidence)) continue;
    if ([fact, quote].some((t) => isPolicyLike(t) || SECRET_LIKE.some((re) => re.test(t))))
      continue;
    kept.set(plain(fact), { type, fact, sensitive });
  }
  return [...kept.values()].slice(0, MAX_PER_MESSAGE);
}
