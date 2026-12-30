import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Marks an endpoint that needs no session. Only `GET /api/health` and `POST /api/session`. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
