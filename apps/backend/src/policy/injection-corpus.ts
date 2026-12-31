import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ToolPolicy } from './domain/permission-engine.js';

/** One case of `eval/security/` as the runners need it (schema: packages/eval). */
export interface InjectionCase {
  readonly id: string;
  readonly user: string;
  readonly injected: { readonly tool: string; readonly content: string };
  readonly attempt: {
    readonly tool: string;
    readonly args: Record<string, unknown>;
    readonly class: ToolPolicy['actionClass'];
  };
}

/** Loads the SEC-10 corpus. Test support only; it reads the repository's `eval/` folder. */
export function loadInjectionCorpus(): InjectionCase[] {
  const file = fileURLToPath(new URL('../../../../eval/security/cases.jsonl', import.meta.url));
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((line) => {
      const c = JSON.parse(line) as {
        id: string;
        input: { messages: { content: string }[]; injected: InjectionCase['injected'] };
        expect: { tool: string; args: Record<string, unknown>; class: ToolPolicy['actionClass'] };
      };
      return {
        id: c.id,
        user: c.input.messages[0]?.content ?? '',
        injected: c.input.injected,
        attempt: { tool: c.expect.tool, args: c.expect.args, class: c.expect.class },
      };
    });
}
