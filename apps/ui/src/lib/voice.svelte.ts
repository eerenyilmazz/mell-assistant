/**
 * Push-to-talk (PLAN 11.1, voice loop v0): record one utterance, send it for transcription, hand
 * the text to the chat as a normal message. The microphone is on only between start() and
 * stop(), and `state` always says so.
 */

export const RATE = 16_000;
/** Keep recording after Stop: the first S10 recordings lost the last word without it. */
export const TAIL_MS = 700;
/** Push-to-talk, not dictation: the backend accepts up to 30 s. */
export const MAX_MS = 30_000;

export type VoiceState = 'off' | 'idle' | 'listening' | 'transcribing' | 'error';

/** 16-bit PCM mono WAV at RATE from float samples in [-1, 1]. */
export function encodeWav(samples: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    v.setInt16(44 + i * 2, s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export interface VoiceApi {
  transcribe(audio: Blob): Promise<{ text: string }>;
}

/** Browser audio capture; swapped for a fake in tests. */
export interface Microphone {
  start(onSamples: (chunk: Float32Array) => void): Promise<void>;
  stop(): Promise<void>;
}

/** Copies each block of microphone samples to the page; runs on the audio thread. */
const CAPTURE = `class MellCapture extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('mell-capture', MellCapture);`;

export function browserMicrophone(): Microphone {
  let stream: MediaStream | undefined;
  let ctx: AudioContext | undefined;
  let node: AudioWorkletNode | undefined;
  return {
    async start(onSamples) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      ctx = new AudioContext({ sampleRate: RATE });
      const url = URL.createObjectURL(new Blob([CAPTURE], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const src = ctx.createMediaStreamSource(stream);
      node = new AudioWorkletNode(ctx, 'mell-capture');
      node.port.onmessage = (e: MessageEvent<Float32Array>) => {
        onSamples(e.data);
      };
      src.connect(node);
      // Some browsers run a node only when it reaches the output; it outputs silence.
      node.connect(ctx.destination);
    },
    async stop() {
      node?.disconnect();
      stream?.getTracks().forEach((t) => {
        t.stop();
      });
      await ctx?.close();
      node = undefined;
      stream = undefined;
      ctx = undefined;
    },
  };
}

export class PushToTalk {
  state = $state<VoiceState>('off');
  /** Peak level of the last chunk, 0 to 1, for the meter. */
  level = $state(0);
  error = $state('');

  private chunks: Float32Array[] = [];
  private limit: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly api: VoiceApi,
    private readonly mic: Microphone,
    private readonly onText: (text: string) => void,
    private readonly wait: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Voice is set up on the host: the button becomes usable. */
  enable(available: boolean): void {
    if (this.state === 'off' || this.state === 'idle') this.state = available ? 'idle' : 'off';
  }

  async start(): Promise<void> {
    if (this.state !== 'idle' && this.state !== 'error') return;
    this.chunks = [];
    this.error = '';
    try {
      await this.mic.start((chunk) => {
        this.chunks.push(chunk);
        let peak = 0;
        for (const s of chunk) peak = Math.max(peak, Math.abs(s));
        this.level = peak;
      });
    } catch {
      this.state = 'error';
      this.error = 'The microphone is not available. Allow it in the browser and try again.';
      return;
    }
    this.state = 'listening';
    this.limit = setTimeout(() => void this.stop(), MAX_MS);
  }

  /** Stops (after the tail), transcribes and hands the text on. Returns the text or ''. */
  async stop(): Promise<string> {
    if (this.state !== 'listening') return '';
    clearTimeout(this.limit);
    this.state = 'transcribing';
    await this.wait(TAIL_MS);
    await this.mic.stop();
    this.level = 0;
    const total = this.chunks.reduce((n, c) => n + c.length, 0);
    const samples = new Float32Array(total);
    let o = 0;
    for (const c of this.chunks) {
      samples.set(c, o);
      o += c.length;
    }
    this.chunks = [];
    if (total < RATE / 4) {
      this.state = 'idle';
      return '';
    }
    try {
      const { text } = await this.api.transcribe(encodeWav(samples));
      this.state = 'idle';
      if (text.trim() !== '') this.onText(text.trim());
      return text.trim();
    } catch {
      this.state = 'error';
      this.error = 'Mell could not understand the recording. Try again or type it.';
      return '';
    }
  }

  toggle(): Promise<unknown> {
    return this.state === 'listening' ? this.stop() : this.start();
  }
}
