import { z } from 'zod';

/** `GET /api/voice/status` */
export const VoiceStatusResponse = z.object({ available: z.boolean() });
export type VoiceStatusResponse = z.infer<typeof VoiceStatusResponse>;

/** `POST /api/voice/transcriptions` (body: audio/wav). The client sends `text` as a message. */
export const TranscriptionResponse = z.object({
  text: z.string(),
  /** A near-miss of a known name was corrected (spike S10). */
  corrected: z.boolean(),
  durationMs: z.number().int(),
});
export type TranscriptionResponse = z.infer<typeof TranscriptionResponse>;

/** `POST /api/voice/speech` -> audio/wav */
export const SpeechRequest = z.object({ text: z.string().min(1).max(4000) });
export type SpeechRequest = z.infer<typeof SpeechRequest>;
