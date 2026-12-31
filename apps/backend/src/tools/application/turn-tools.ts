import type { ToolCallOutcome, TurnToolsPort } from '../../conversation/domain/turn.js';
import { ApiError } from '../../common/api-error.js';
import type { ToolCatalog } from './tool-catalog.js';

/** Upper bound on tool output sent back to the model (PLAN 9.8: results are bounded). */
const MAX_RESULT_CHARS = 8000;

/** Text parts of an MCP `CallToolResult`, else its JSON; cut to the bound. */
export function resultText(value: unknown): { content: string; refused: boolean } {
  const result = (typeof value === 'object' && value !== null ? value : {}) as {
    content?: unknown;
    isError?: unknown;
    structuredContent?: unknown;
  };
  const parts = Array.isArray(result.content)
    ? (result.content as readonly unknown[]).flatMap((p) =>
        typeof p === 'object' &&
        p !== null &&
        (p as { type?: unknown }).type === 'text' &&
        typeof (p as { text?: unknown }).text === 'string'
          ? [(p as { text: string }).text]
          : [],
      )
    : [];
  const text =
    parts.length > 0 ? parts.join('\n') : JSON.stringify(result.structuredContent ?? value ?? null);
  const content =
    text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)}\n[truncated]` : text;
  return { content, refused: result.isError === true };
}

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
