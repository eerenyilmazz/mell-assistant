import { Controller, Get, Inject } from '@nestjs/common';
import type { SecretsMode } from '../domain/secret-store.js';
import { SECRETS_MODE } from '../tokens.js';

@Controller('api/secrets')
export class SecretsController {
  constructor(@Inject(SECRETS_MODE) private readonly mode: SecretsMode) {}

  /** Lets the UI show the "unlock the secret store" banner. Never returns a secret. */
  @Get('status')
  status(): { mode: SecretsMode } {
    return { mode: this.mode };
  }
}
