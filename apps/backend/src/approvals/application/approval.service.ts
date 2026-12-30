import type { ApprovalResponse } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import type { ApprovalRepository } from '../domain/approval.js';

export interface ApprovalsApi {
  pending(): Promise<ApprovalResponse[]>;
  decide(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse>;
}

export class ApprovalService implements ApprovalsApi {
  constructor(private readonly repo: ApprovalRepository) {}

  pending(): Promise<ApprovalResponse[]> {
    return this.repo.pending();
  }

  async decide(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse> {
    await this.repo.expire();
    const decided = await this.repo.decide(id, decision);
    if (decided === undefined) {
      throw new ApiError(409, 'APPROVAL_EXPIRED', 'The approval is no longer pending.');
    }
    return decided;
  }
}
