import { describe, expect, it } from 'vitest';
import { MAX_MS, PushToTalk, RATE, TAIL_MS, encodeWav, type Microphone } from './voice.svelte.js';

function fakeMic(seconds: number, fail = false) {
  const log: string[] = [];
  const mic: Microphone = {
    start: (onSamples) => {
      if (fail) return Promise.reject(new Error('denied'));
      log.push('start');
      onSamples(new Float32Array(Math.round(seconds * RATE)).fill(0.25));
      return Promise.resolve();
    },
    stop: () => {
      log.push('stop');
      return Promise.resolve();
    },
  };
  return { mic, log };
}

const waits: number[] = [];
const wait = (ms: number) => {
  waits.push(ms);
  return Promise.resolve();
};

describe('push-to-talk (PLAN 11.1)', () => {
  it('encodes 16 kHz 16-bit mono WAV', async () => {
    const wav = encodeWav(new Float32Array([0, 1, -1]));
    const b = new DataView(await wav.arrayBuffer());
    expect(wav.type).toBe('audio/wav');
    expect(b.byteLength).toBe(44 + 6);
    expect(b.getUint32(24, true)).toBe(RATE);
    expect(b.getInt16(46, true)).toBe(0x7fff);
  });

  it('records, keeps the tail, transcribes and hands the text to the chat', async () => {
    const { mic, log } = fakeMic(1.2);
    const sent: string[] = [];
    let uploaded: Blob | undefined;
    const ptt = new PushToTalk(
      { transcribe: (a) => ((uploaded = a), Promise.resolve({ text: ' Sesi kıs ' })) },
      mic,
      (t) => sent.push(t),
      wait,
    );
    expect(ptt.state).toBe('off');
    ptt.enable(true);
    await ptt.toggle();
    expect(ptt.state).toBe('listening');
    expect(ptt.level).toBeCloseTo(0.25);
    await ptt.toggle();
    expect(log).toEqual(['start', 'stop']);
    expect(waits).toContain(TAIL_MS);
    expect(sent).toEqual(['Sesi kıs']);
    expect(uploaded?.size).toBe(44 + Math.round(1.2 * RATE) * 2);
    expect(ptt.state).toBe('idle');
    expect(MAX_MS).toBe(30_000);
  });

  it('a very short press sends nothing; a denied microphone says so; off stays off', async () => {
    const short = new PushToTalk(
      { transcribe: () => Promise.reject(new Error('x')) },
      fakeMic(0.1).mic,
      () => {},
      wait,
    );
    short.enable(true);
    await short.start();
    expect(await short.stop()).toBe('');
    expect(short.state).toBe('idle');

    const denied = new PushToTalk(
      { transcribe: () => Promise.resolve({ text: 'x' }) },
      fakeMic(1, true).mic,
      () => {},
      wait,
    );
    denied.enable(true);
    await denied.start();
    expect(denied.state).toBe('error');
    expect(denied.error).toMatch(/microphone/i);

    const off = new PushToTalk(
      { transcribe: () => Promise.resolve({ text: 'x' }) },
      fakeMic(1).mic,
      () => {},
      wait,
    );
    off.enable(false);
    await off.start();
    expect(off.state).toBe('off');
  });
});
