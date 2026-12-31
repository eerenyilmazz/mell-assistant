import type { ToolCallOutcome, TurnToolsPort } from '../../conversation/domain/turn.js';
import { ApiError } from '../../common/api-error.js';
import type { ToolCatalog } from './tool-catalog.js';
import { resultText } from './tool-result.js';

/** Adapts the tool gate to the port the turn pipeline uses. */
export function turnTools(catalog: ToolCatalog): TurnToolsPort {
  return {
    async offered() {
      return (await catalog.activeDefinitions()).map((d) => ({
        name: d.name,
        description: d.description ?? '',
        parameters: d.inputSchema ?? { type: 'object', properties: {} },
      }));
    },
    async call(call, signal, tainted): Promise<ToolCallOutcome> {
      const turn = { tainted, preApproved: new Set<string>() };
      try {
        const outcome = await catalog.call(call.name, call.args, signal, turn);
        if (outcome.kind === 'approval_required') {
          return {
            kind: 'approval_required',
            approvalId: outcome.approval.id,
            expiresAt: outcome.approval.expiresAt,
          };
        }
        return { kind: 'result', ...resultText(outcome.value), tainted: turn.tainted };
      } catch (error) {
        if (signal.aborted) throw error;
        if (error instanceof ApiError && error.code === 'POLICY_DENIED') {
          return { kind: 'blocked', reason: error.detail ?? 'not allowed' };
        }
        // Never pass internals to the model or the user; the activity log has the outcome.
        return { kind: 'error', reason: 'the tool did not answer' };
      }
    },
  };
}
