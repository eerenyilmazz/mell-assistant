import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HARD_LIMITS, renderPersona } from './domain/persona.js';

test('the persona layer renders the settings, then the fixed limits (ADR 0028)', () => {
  const text = renderPersona({
    name: 'Mell',
    tone: 'calm',
    formality: 'neutral',
    register: { tr: 'siz değil sen' },
    boundaries: ['medical diagnoses'],
  });
  assert.ok(text?.startsWith('You are Mell, a personal assistant.'));
  assert.match(text ?? '', /Tone: calm\./);
  assert.match(text ?? '', /In Turkish: siz değil sen\./);
  assert.match(text ?? '', /Never: medical diagnoses\./);
  for (const limit of HARD_LIMITS) assert.ok(text?.includes(limit), limit);
  assert.ok(
    (text ?? '').indexOf('Fixed rules') > (text ?? '').indexOf('Never:'),
    'limits come last',
  );
});

test('no name, no persona layer; bad settings are ignored, never half-rendered', () => {
  assert.equal(renderPersona({}), null);
  assert.equal(renderPersona({ name: 'Mell', formality: 'sarcastic' }), null);
  assert.equal(renderPersona(null), null);
});

test('eval/persona/system.txt is the layer the default persona renders', () => {
  const file = fileURLToPath(new URL('../../../../eval/persona/system.txt', import.meta.url));
  // Regenerate the file when the default persona or the fixed rules change.
  assert.equal(readFileSync(file, 'utf8'), `${renderPersona({ name: 'Mell' }) ?? ''}\n`);
});
