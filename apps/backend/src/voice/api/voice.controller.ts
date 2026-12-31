import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Res } from '@nestjs/common';
import {
  SpeechRequest,
  type TranscriptionResponse,
  type VoiceStatusResponse,
} from '@mell/contracts';
import type { FastifyReply } from 'fastify';
import { ApiError } from '../../common/api-error.js';
import { parseBody, requireIdempotencyKey } from '../../common/idempotency.js';
import type { VoiceApi } from '../application/voice.service.js';
import { VOICE } from '../tokens.js';

@Controller('api/voice')
export class VoiceController {
  constructor(@Inject(VOICE) private readonly voice: VoiceApi) {}

  @Get('status')
  status(): VoiceStatusResponse {
    return { available: this.voice.available() };
  }

  /** Push-to-talk audio (16-bit PCM WAV, up to 30 s) -> transcript, to be sent as a message. */
  @Post('transcriptions')
  @HttpCode(200)
  transcribe(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
  ): Promise<TranscriptionResponse> {
    requireIdempotencyKey(key);
    if (!Buffer.isBuffer(body)) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Send audio/wav.', [
        { field: 'body', message: 'audio/wav' },
      ]);
    }
    return this.voice.transcribe(body);
  }

  /** A reply read aloud with the persona's voice (PLAN 11.1). */
  @Post('speech')
  @HttpCode(200)
  async speak(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string | undefined,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    requireIdempotencyKey(key);
    const audio = await this.voice.speak(parseBody(SpeechRequest, body).text);
    await reply.header('content-type', 'audio/wav').header('cache-control', 'no-store').send(audio);
  }
}
