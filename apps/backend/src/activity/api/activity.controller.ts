import { Controller, Get, Inject, Query } from '@nestjs/common';
import type { ActivityResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import type { ActivityLog } from '../domain/activity.js';
import { ACTIVITY } from '../tokens.js';

@Controller('api/activity')
export class ActivityController {
  constructor(@Inject(ACTIVITY) private readonly activity: ActivityLog) {}

  /** Newest first. `type` is an event type or a prefix such as `approval`. */
  @Get()
  async list(
    @Query('limit') limit?: string,
    @Query('type') type?: string,
  ): Promise<{ items: ActivityResponse[] }> {
    const n = limit === undefined ? 100 : Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 500) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'limit must be 1 to 500.', [
        { field: 'limit', message: 'integer 1..500' },
      ]);
    }
    if (type !== undefined && !/^[a-z]+(\.[a-z_]+)*$/.test(type)) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Unknown activity type.', [
        { field: 'type', message: 'event type or prefix' },
      ]);
    }
    return { items: await this.activity.list(n, type) };
  }
}
