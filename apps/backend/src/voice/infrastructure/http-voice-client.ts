import { z } from 'zod';
import type { VoicePort } from '../domain/voice.js';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const Transcript = z.object({ text: z.string().max(4000), durationMs: z.number().int().min(0) });

/**
 * The local voice service (apps/voice/server.py). Loopback only, like every Mell service
 * (PLAN 12.1); the token comes from the environment and goes only in the Authorization header.
 */
export class HttpVoiceClient implements VoicePort {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly timeoutMs = 30_000,
  ) {
    if (!LOOPBACK.has(new URL(baseUrl).hostname)) {
      throw new Error('The voice service must run on this host (loopback URL).');
    }
  }

  private signal(signal?: AbortSignal): AbortSignal {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    return signal === undefined ? timeout : AbortSignal.any([signal, timeout]);
  }

  async transcribe(
    audio: Buffer,
    vocabulary: readonly string[],
    signal?: AbortSignal,
  ): Promise<{ text: string; durationMs: number }> {
    const res = await fetch(new URL('/stt', this.baseUrl), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.token}`,
        'content-type': 'audio/wav',
        // Percent-encoded: header values cannot hold letters such as ı, ş or ğ.
        'x-vocabulary': encodeURIComponent(JSON.stringify(vocabulary.slice(0, 200))),
      },
      body: new Uint8Array(audio),
      signal: this.signal(signal),
    });
    if (!res.ok) throw new Error(`voice service returned ${String(res.status)}`);
    return Transcript.parse(await res.json());
  }

  async speak(text: string, signal?: AbortSignal): Promise<Buffer> {
    const res = await fetch(new URL('/tts', this.baseUrl), {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: this.signal(signal),
    });
    if (!res.ok) throw new Error(`voice service returned ${String(res.status)}`);
    return Buffer.from(await res.arrayBuffer());
  }
}
