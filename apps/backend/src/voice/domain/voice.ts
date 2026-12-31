/** What the turn pipeline needs from a speech engine (PLAN 11.1, voice loop v0). */
export interface VoicePort {
  transcribe(
    audio: Buffer,
    vocabulary: readonly string[],
    signal?: AbortSignal,
  ): Promise<{ text: string; durationMs: number }>;
  speak(text: string, signal?: AbortSignal): Promise<Buffer>;
}

const fold = (s: string): string =>
  s
    .replace(/I/g, 'ı')
    .replace(/İ/g, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, '');

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Similarity from 0 to 1 of two folded strings. */
const similarity = (a: string, b: string): number =>
  a.length === 0 && b.length === 0 ? 1 : 1 - distance(a, b) / Math.max(a.length, b.length);

/**
 * Spike S10: speech recognition spells known names loosely ("Mel" for Mell, "IntelliJ, Mell" for
 * IntelliJ'de Mell). A run of words close to a name Mell knows is replaced by that name; a
 * Turkish suffix after an apostrophe is kept. Conservative: one letter off for names of 4+ letters
 * ("Mel" -> Mell, but not "mal"), otherwise 80% similar.
 */
export function correctNames(text: string, names: readonly string[]): string {
  const known = names
    .map((n) => ({ name: n, folded: fold(n), words: n.split(/\s+/).length }))
    .filter((n) => n.folded.length >= 3)
    .sort((a, b) => b.words - a.words);
  const words = text.split(/\s+/).filter((w) => w !== '');
  const out: string[] = [];
  for (let i = 0; i < words.length;) {
    let replaced = false;
    for (const n of known) {
      const span = words.slice(i, i + n.words);
      if (span.length < n.words) continue;
      const last = span[span.length - 1] ?? '';
      const apostrophe = last.search(/['’]/);
      const suffix = apostrophe >= 0 ? last.slice(apostrophe) : '';
      const trailing = /[.,;:!?]+$/.exec(last)?.[0] ?? '';
      const core = [...span.slice(0, -1), apostrophe >= 0 ? last.slice(0, apostrophe) : last].join(
        ' ',
      );
      const candidate = fold(core);
      const close =
        (n.folded.length >= 4 && distance(candidate, n.folded) <= 1) ||
        similarity(candidate, n.folded) >= 0.8;
      if (close) {
        out.push(n.name + (suffix === '' ? trailing : suffix));
        i += n.words;
        replaced = true;
        break;
      }
    }
    if (!replaced) {
      out.push(words[i] ?? '');
      i += 1;
    }
  }
  return out.join(' ');
}
