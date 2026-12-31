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
