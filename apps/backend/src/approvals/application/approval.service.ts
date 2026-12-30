import type { ApprovalResponse } from '@mell/contracts';
import type { ActivityLog } from '../../activity/domain/activity.js';
import { ApiError } from '../../common/api-error.js';
import type { ApprovalRepository } from '../domain/approval.js';

export interface ApprovalsApi {
  pending(): Promise<ApprovalResponse[]>;
  decide(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse>;
}

export class ApprovalService implements ApprovalsApi {
  constructor(
    private readonly repo: ApprovalRepository,
    private readonly activity?: ActivityLog,
  ) {}

  pending(): Promise<ApprovalResponse[]> {
    return this.repo.pending();
  }

  async decide(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse> {
    await this.repo.expire();
    const decided = await this.repo.decide(id, decision);
    if (decided === undefined) {
      throw new ApiError(409, 'APPROVAL_EXPIRED', 'The approval is no longer pending.');
    }
    // Time to decide feeds the approval-fatigue measure (PLAN 9.12).
    await this.activity?.record('approval.decided', {
      approvalId: id,
      decision,
      decideMs: Math.max(0, Date.now() - Date.parse(decided.createdAt)),
    });
    return decided;
  }
}
