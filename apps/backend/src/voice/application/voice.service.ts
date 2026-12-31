import type { ActivityLog } from '../../activity/domain/activity.js';
import { ApiError } from '../../common/api-error.js';
import { correctNames, type VoicePort } from '../domain/voice.js';

export interface VoiceApi {
  available(): boolean;
  transcribe(audio: Buffer): Promise<{ text: string; corrected: boolean; durationMs: number }>;
  speak(text: string): Promise<Buffer>;
}

/** Longest WAV accepted: 30 s of 16 kHz 16-bit mono plus header (push-to-talk, not dictation). */
export const MAX_AUDIO_BYTES = 16_000 * 2 * 30 + 1024;
export const MAX_SPEECH_CHARS = 4000;

/**
 * Voice loop v0 (PLAN 11.1): whole-utterance speech to text and text to speech. The transcript
 * is sent by the client as a normal message, so it passes the same turn pipeline, Permission
 * Engine and on-screen approvals as typed text.
 */
export class VoiceService implements VoiceApi {
  constructor(
    private readonly port: VoicePort | undefined,
    /** Names Mell knows (projects, apps); they bias recognition and correct near misses. */
    private readonly vocabulary: () => Promise<readonly string[]>,
    private readonly activity?: ActivityLog,
  ) {}

  available(): boolean {
    return this.port !== undefined;
  }

  private engine(): VoicePort {
    if (this.port === undefined) {
      throw new ApiError(503, 'NOT_READY', 'Voice is not set up on this host.');
    }
    return this.port;
  }

  async transcribe(
    audio: Buffer,
  ): Promise<{ text: string; corrected: boolean; durationMs: number }> {
    if (audio.length < 44 || audio.length > MAX_AUDIO_BYTES) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Send a WAV of up to 30 seconds.', [
        { field: 'body', message: 'audio/wav, up to 30 s' },
      ]);
    }
    const names = await this.vocabulary();
    let raw: { text: string; durationMs: number };
    try {
      raw = await this.engine().transcribe(audio, names);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'NOT_READY', 'The voice service did not answer.');
    }
    const text = correctNames(raw.text, names);
    // Content-free: counts and timings only, never the words (PLAN 9.10).
    await this.activity?.record('voice.transcribed', {
      words: text.split(/\s+/).filter((w) => w !== '').length,
      durationMs: raw.durationMs,
      corrected: text !== raw.text,
    });
    return { text, corrected: text !== raw.text, durationMs: raw.durationMs };
  }

  async speak(text: string): Promise<Buffer> {
    const clean = text.trim();
    if (clean === '' || clean.length > MAX_SPEECH_CHARS) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Text of 1 to 4000 characters.', [
        { field: 'text', message: '1 to 4000 characters' },
      ]);
    }
    try {
      return await this.engine().speak(clean);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'NOT_READY', 'The voice service did not answer.');
    }
  }
}
