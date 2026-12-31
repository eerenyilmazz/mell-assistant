/**
 * Explicit memory instructions in a chat message (PLAN 10.3, Phase 2): memory is written only when
 * the user says so. Detection is a fixed phrase list, never the model's judgement, so a model or a
 * tainted text cannot invent a write.
 */
export type MemoryIntent =
  | { readonly kind: 'remember'; readonly content: string }
  | { readonly kind: 'forget'; readonly query: string };

const REMEMBER_TRAILING = [
  /[,.;:!\s]*(?:lütfen\s+)?(?:bunu|şunu)\s+(?:aklında\s+tut|hatırla|unutma)(?:\s+lütfen)?[.!\s]*$/iu,
  /[,.;:!\s]*(?:please\s+)?remember\s+(?:this|that)(?:\s+please)?[.!\s]*$/iu,
];
const REMEMBER_LEADING = [
  /^\s*(?:lütfen\s+)?(?:hatırla|aklında\s+tut|unutma)\s*[:,-]\s*/iu,
  /^\s*(?:please\s+)?remember(?:\s+that)?\s*[:,-]?\s+/iu,
];
const FORGET = [
  /^\s*(?:lütfen\s+)?(?:bu\s+bilgiyi|bunu|şunu)?\s*(?:tamamen\s+)?unut\b\s*[:,-]?\s*/iu,
  /^\s*(?:please\s+)?forget\b(?:\s+(?:about|that))?\s*[:,-]?\s*/iu,
];
/** "Postgres sürümünü unut": the subject comes first (Turkish word order). */
const FORGET_TRAILING = /[,.;:\s]+(?:tamamen\s+)?unut(?:\s+lütfen)?[.!\s]*$/iu;

const tidy = (text: string): string =>
  text.replace(/\s+/g, ' ').replace(/^[\s.,;:!?-]+|[\s.,;:!?-]+$/g, '');

export function parseMemoryIntent(message: string): MemoryIntent | undefined {
  for (const pattern of FORGET) {
    const match = pattern.exec(message);
    if (match !== null) {
      // "unutma" (do not forget) is a remember instruction, not a forget.
      if (/^\s*(?:lütfen\s+)?unutma/iu.test(message)) break;
      return { kind: 'forget', query: tidy(message.slice(match[0].length)) };
    }
  }
  const trailing = FORGET_TRAILING.exec(message);
  if (trailing !== null) {
    return { kind: 'forget', query: tidy(message.slice(0, trailing.index)) };
  }
  for (const pattern of [...REMEMBER_TRAILING, ...REMEMBER_LEADING]) {
    const match = pattern.exec(message);
    if (match === null) continue;
    const content = tidy(
      match.index === 0 ? message.slice(match[0].length) : message.slice(0, match.index),
    );
    return content === '' ? undefined : { kind: 'remember', content };
  }
  return undefined;
}
