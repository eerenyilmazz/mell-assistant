import assert from 'node:assert/strict';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { ApiError } from '../common/api-error.js';
import { UI_ORIGIN, idleDeps, startTestApp } from '../testing.js';
import { MAX_AUDIO_BYTES, VoiceService } from './application/voice.service.js';
import { type VoicePort, correctNames } from './domain/voice.js';
import { HttpVoiceClient } from './infrastructure/http-voice-client.js';

/** A minimal 16-bit PCM WAV: header plus `samples` zero samples at 16 kHz. */
function wav(samples = 1600): Buffer {
  const b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples * 2, 40);
  return b;
}

const fakePort = (text: string, seen: string[][] = []): VoicePort => ({
  transcribe: (_audio, vocabulary) => {
    seen.push([...vocabulary]);
    return Promise.resolve({ text, durationMs: 120 });
  },
  speak: (t) => Promise.resolve(Buffer.from(`RIFF${t}`)),
});

test('S10: near misses of known names are corrected, suffixes kept, other words left alone', () => {
  const names = ['Mell', 'IntelliJ', 'Visual Studio Code', 'Wick API'];
  assert.equal(correctNames('Mel projesini aç.', names), 'Mell projesini aç.');
  assert.equal(
    correctNames("Intellij'de Mel'in projesini aç", names),
    "IntelliJ'de Mell'in projesini aç",
  );
  assert.equal(correctNames("Visual Studio Kod'u aç", names), "Visual Studio Code'u aç");
  assert.equal(correctNames('Wick APİ projesini aç', names), 'Wick API projesini aç');
  // Too far from any name: unchanged (no guessing).
  assert.equal(correctNames('İyi geceler mal.', names), 'İyi geceler mal.');
  assert.equal(correctNames('Videos de Kodaj', names), 'Videos de Kodaj');
});

test('the service checks size, corrects names, and logs no words', async () => {
  const recorded: Record<string, unknown>[] = [];
  const seen: string[][] = [];
  const svc = new VoiceService(
    fakePort('Mel bunu hatırla', seen),
    () => Promise.resolve(['Mell']),
    {
      record: (_t: string, p: Record<string, unknown>) => {
        recorded.push(p);
        return Promise.resolve();
      },
    } as never,
  );
  const r = await svc.transcribe(wav());
  assert.deepEqual(r, { text: 'Mell bunu hatırla', corrected: true, durationMs: 120 });
  assert.deepEqual(seen, [['Mell']], 'the names bias recognition');
  assert.deepEqual(recorded, [{ words: 3, durationMs: 120, corrected: true }]);
  assert.doesNotMatch(JSON.stringify(recorded), /hatırla/);
  await assert.rejects(svc.transcribe(Buffer.alloc(MAX_AUDIO_BYTES + 1)), /VALIDATION_FAILED/);
  await assert.rejects(svc.speak('  '), /VALIDATION_FAILED/);
});

test('without a voice service, or when it fails, the answer is a clear NOT_READY', async () => {
  const off = new VoiceService(undefined, () => Promise.resolve([]));
  assert.equal(off.available(), false);
  await assert.rejects(
    off.transcribe(wav()),
    (e: unknown) => e instanceof ApiError && e.code === 'NOT_READY',
  );
  const broken = new VoiceService(
    {
      transcribe: () => Promise.reject(new Error('boom')),
      speak: () => Promise.reject(new Error('boom')),
    },
    () => Promise.resolve([]),
  );
  await assert.rejects(
    broken.transcribe(wav()),
    (e: unknown) => e instanceof ApiError && e.code === 'NOT_READY',
  );
});

test('the client is loopback only, sends the token in the header and the names percent-encoded', async () => {
  assert.throws(() => new HttpVoiceClient('http://192.168.1.5:7701', 't'), /loopback/);
  const seen: {
    url: string;
    auth: string | undefined;
    vocab: string | undefined;
    bytes: number;
  }[] = [];
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let n = 0;
    req.on('data', (c: Buffer) => {
      n += c.length;
    });
    req.on('end', () => {
      seen.push({
        url: req.url ?? '',
        auth: req.headers.authorization,
        vocab: req.headers['x-vocabulary'] as string | undefined,
        bytes: n,
      });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ text: 'tamam', durationMs: 5 }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address() as AddressInfo;
  try {
    const client = new HttpVoiceClient(`http://127.0.0.1:${String(port)}`, 'secret-token');
    const r = await client.transcribe(wav(10), ['Mell', 'Işık projesi']);
    assert.deepEqual(r, { text: 'tamam', durationMs: 5 });
    assert.equal(seen.at(0)?.auth, 'Bearer secret-token');
    assert.deepEqual(JSON.parse(decodeURIComponent(seen.at(0)?.vocab ?? '')), [
      'Mell',
      'Işık projesi',
    ]);
    assert.equal(seen.at(0)?.bytes, 64);
  } finally {
    await new Promise<void>((ok) =>
      server.close(() => {
        ok();
      }),
    );
  }
});

test('POST /api/voice/transcriptions takes a raw WAV body and needs a session', async () => {
  const t = await startTestApp(
    {},
    { ...idleDeps, voice: new VoiceService(fakePort('Sesi kıs'), () => Promise.resolve([])) },
  );
  try {
    const anon = await t.request('POST', '/api/voice/transcriptions', {
      headers: { origin: UI_ORIGIN, 'content-type': 'audio/wav' },
      payload: wav(),
    });
    assert.equal(anon.statusCode, 401);
    const { cookie, csrf } = await t.login();
    const res = await t.request('POST', '/api/voice/transcriptions', {
      headers: {
        cookie,
        origin: UI_ORIGIN,
        'x-csrf-token': csrf,
        'idempotency-key': crypto.randomUUID(),
        'content-type': 'audio/wav',
      },
      payload: wav(),
    });
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(res.json(), { text: 'Sesi kıs', corrected: false, durationMs: 120 });
    const speech = await t.request('POST', '/api/voice/speech', {
      headers: {
        cookie,
        origin: UI_ORIGIN,
        'x-csrf-token': csrf,
        'idempotency-key': crypto.randomUUID(),
        'content-type': 'application/json',
      },
      payload: { text: 'Tamam' },
    });
    assert.equal(speech.statusCode, 200);
    assert.equal(speech.headers['content-type'], 'audio/wav');
  } finally {
    await t.close();
  }
});
