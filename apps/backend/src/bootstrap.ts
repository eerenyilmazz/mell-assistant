import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Logger } from 'pino';
import { buildAppModule, type AppDeps } from './app.module.js';
import type { AppConfig } from './common/config.js';
import { MAX_AUDIO_BYTES } from './voice/application/voice.service.js';

// X-Correlation-Id is untrusted input: accept only a short safe token, else generate one.
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function createApp(
  config: AppConfig,
  logger: Logger,
  deps: AppDeps,
): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    buildAppModule(config, logger, deps),
    new FastifyAdapter({ forceCloseConnections: true }),
    { logger: false },
  );
  // Push-to-talk audio for /api/voice/transcriptions arrives as a raw WAV body (≤ 30 s).
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(
      'audio/wav',
      { parseAs: 'buffer', bodyLimit: MAX_AUDIO_BYTES },
      (_req, body, done) => {
        done(null, body);
      },
    );
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', (req, reply, done) => {
      const incoming = req.headers['x-correlation-id'];
      const id = typeof incoming === 'string' && SAFE_ID.test(incoming) ? incoming : randomUUID();
      void reply.header('x-correlation-id', id);
      done();
    });
  return app;
}
