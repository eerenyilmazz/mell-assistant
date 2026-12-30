import DOMPurify from 'dompurify';
import { Lexer, Parser, type Token } from 'marked';

export interface Block {
  /** Sanitised HTML. */
  readonly html: string;
  /** Closed blocks never change again and are never re-rendered. */
  readonly closed: boolean;
}

/** Model output is untrusted (PLAN 9.5, 16.0 rule 4): every block is sanitised before insertion. */
function render(token: Token): string {
  const html = Parser.parse([token] as Token[]);
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_ATTR: ['style'] });
}

/**
 * Splits Markdown into top-level blocks (PLAN 16.0 rule 1). All blocks but the last are closed;
 * `previous` lets a caller reuse the HTML of blocks that are already closed, so only the open
 * block is parsed and sanitised again for each batch of tokens.
 */
export function toBlocks(markdown: string, previous: readonly Block[] = []): Block[] {
  const tokens = new Lexer().lex(markdown).filter((t) => t.type !== 'space');
  return tokens.map((token, i) => {
    const closed = i < tokens.length - 1;
    const reusable = previous[i];
    if (closed && reusable?.closed === true) return reusable;
    return { html: render(token), closed };
  });
}
