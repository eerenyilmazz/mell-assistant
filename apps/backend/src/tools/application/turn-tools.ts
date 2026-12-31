import type { ToolCallOutcome, TurnToolsPort } from '../../conversation/domain/turn.js';
import { ApiError } from '../../common/api-error.js';
import type { ToolCatalog } from './tool-catalog.js';
import { resultText } from './tool-result.js';

/** Adapts the tool gate to the port the turn pipeline uses. */
export function turnTools(
  catalog: ToolCatalog,
  /** Tools of pre-approved packs (PLAN 6.3); the engine still limits what this allows. */
  preApproved: (profileId: string) => ReadonlySet<string> = () => new Set(),
): TurnToolsPort {
  return {
    async offered(profileId) {
      return (await catalog.activeDefinitions(profileId)).map((d) => ({
        name: d.name,
        description: d.description ?? '',
        parameters: d.inputSchema ?? { type: 'object', properties: {} },
      }));
    },
    async runApproved(approvalId, signal) {
      try {
        const ran = await catalog.runApproved(approvalId, signal);
        if (ran.status === 'approval_required') {
          // The new approval's expiry is read from the pending list by the UI.
          return {
            tool: ran.tool,
            outcome: { kind: 'approval_required', approvalId: ran.approvalId, expiresAt: '' },
          };
        }
        return {
          tool: ran.tool,
          outcome: {
            kind: 'result',
            content: ran.content,
            refused: ran.status === 'refused',
            tainted: ran.tainted,
          },
        };
      } catch (error) {
        if (signal.aborted) throw error;
        if (error instanceof ApiError) {
          return {
            tool: 'approved call',
            outcome: { kind: 'blocked', reason: error.detail ?? error.code },
          };
        }
        return {
          tool: 'approved call',
          outcome: { kind: 'error', reason: 'the tool did not answer' },
        };
      }
    },
    async call(call, signal, tainted, profileId): Promise<ToolCallOutcome> {
      const turn = { tainted, preApproved: preApproved(profileId), profileId };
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
        if (error instanceof ApiError && error.code === 'NOT_READY') {
          return { kind: 'error', reason: error.detail ?? 'the tool server is restarting' };
        }
        // Never pass internals to the model or the user; the activity log has the outcome.
        return { kind: 'error', reason: 'the tool did not answer' };
      }
    },
  };
}
