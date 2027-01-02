import { describe, expect, it } from 'vitest';
import { MellApi, ApiProblem } from './api.js';
import { toBlocks } from './markdown.js';
import { SseParser } from './sse.js';

const base = { turnId: 't', correlationId: 'c', schemaVersion: 1 };
const frame = (id: number, event: string, data: object): string =>
  `id: ${String(id)}\nevent: ${event}\ndata: ${JSON.stringify({ ...base, ...data })}\n\n`;

describe('SseParser', () => {
  it('returns events only for complete frames, across arbitrary chunk boundaries', () => {
    const wire =
      frame(1, 'turn.started', { model: 'm' }) + frame(2, 'message.delta', { text: 'Selam' });
    const parser = new SseParser();
    const events = [];
    for (let i = 0; i < wire.length; i += 7) events.push(...parser.push(wire.slice(i, i + 7)));
    expect(events.map((e) => e.event)).toEqual(['turn.started', 'message.delta']);
  });

  it('ignores comments, unknown events and frames that break the contract', () => {
    const parser = new SseParser();
    const wire =
      ': heartbeat\n\n' +
      frame(1, 'something.new', { x: 1 }) +
      'event: message.delta\ndata: {"text": 5}\n\n' +
      'event: message.delta\ndata: not json\n\n' +
      frame(2, 'message.delta', { text: 'ok' });
    expect(parser.push(wire).map((e) => e.event)).toEqual(['message.delta']);
  });

  it('accepts CRLF line endings', () => {
    const parser = new SseParser();
    const events = parser.push(frame(1, 'turn.cancelled', {}).replaceAll('\n', '\r\n'));
    expect(events).toHaveLength(1);
  });
});

describe('toBlocks', () => {
  it('closes every block but the last and reuses closed HTML', () => {
    const first = toBlocks('# Title\n\nfirst paragraph\n\nsecond, still being wri');
    expect(first.map((b) => b.closed)).toEqual([true, true, false]);
    const second = toBlocks('# Title\n\nfirst paragraph\n\nsecond, still being written', first);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[1]);
    expect(second[2]?.html).toContain('written');
  });

  it('sanitises model output: scripts, event handlers and javascript: links are removed', () => {
    const html = (md: string): string =>
      toBlocks(md)
        .map((b) => b.html)
        .join('');
    expect(html('<script>alert(1)</script>')).not.toMatch(/<script/i);
    expect(html('<img src=x onerror="alert(2)">')).not.toMatch(/onerror/i);
    expect(html('[click](javascript:alert(3))')).not.toMatch(/javascript:/i);
    expect(html('<a href="https://example.com" style="position:fixed">x</a>')).not.toMatch(
      /style/i,
    );
  });

  it('renders fenced code as one block, even with blank lines inside', () => {
    expect(toBlocks('```\na\n\nb\n```')).toHaveLength(1);
  });
});

describe('MellApi', () => {
  function recorder(status = 201, body: unknown = { csrfToken: 'csrf-1' }) {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    };
    return { calls, fetcher: fetcher as typeof fetch };
  }

  it('sends the CSRF token and a fresh Idempotency-Key on every POST after login', async () => {
    const { calls, fetcher } = recorder();
    const api = new MellApi(fetcher);
    await api.login('launch');
    expect(api.signedIn).toBe(true);
    await api.createConversation('p', 'm');
    await api.createConversation('p', 'm');
    const posts = calls.slice(1).map((c) => c.init.headers as Record<string, string>);
    expect(posts.every((h) => h['x-csrf-token'] === 'csrf-1')).toBe(true);
    expect(posts[0]?.['idempotency-key']).not.toBe(posts[1]?.['idempotency-key']);
    expect(calls.every((c) => c.init.credentials === 'include')).toBe(true);
  });

  it('turns an error response into an ApiProblem with the problem body', async () => {
    const problem = { code: 'UNAUTHENTICATED', status: 401 };
    const { fetcher } = recorder(401, problem);
    await expect(new MellApi(fetcher).login('bad')).rejects.toMatchObject({
      status: 401,
      problem,
    });
    await expect(new MellApi(fetcher).login('bad')).rejects.toBeInstanceOf(ApiProblem);
  });
});

describe('approval rules (PLAN 9.12)', async () => {
  const { DecisionMeter, canConfirm, frictionOf, scopeLines, secondsLeft } =
    await import('./approvals.js');
  const approval = (actionClass: 'Write' | 'Destructive') => ({
    id: 'a',
    toolName: 'filesystem.delete',
    actionClass,
    args: {},
    resolvedScope: ['a.txt'],
    reason: 'r',
    tainted: false,
    status: 'pending' as const,
    createdAt: '',
    expiresAt: '',
  });

  it('destructive and financial need the tool name typed; other classes one click', () => {
    expect(frictionOf('Destructive')).toBe('typed');
    expect(frictionOf('Financial')).toBe('typed');
    expect(frictionOf('Write')).toBe('click');
    expect(canConfirm(approval('Destructive'), '')).toBe(false);
    expect(canConfirm(approval('Destructive'), 'filesystem.delet')).toBe(false);
    expect(canConfirm(approval('Destructive'), ' filesystem.delete ')).toBe(true);
    expect(canConfirm(approval('Write'), '')).toBe(true);
  });

  it('shows targets from the binding and counts down to zero', () => {
    expect(scopeLines(['a.txt', { path: 'b' }])).toEqual(['a.txt', '{"path":"b"}']);
    expect(scopeLines(null)).toEqual([]);
    expect(secondsLeft('2026-01-01T00:00:10Z', Date.parse('2026-01-01T00:00:00Z'))).toBe(10);
    expect(secondsLeft('2026-01-01T00:00:00Z', Date.parse('2026-01-01T00:01:00Z'))).toBe(0);
  });

  it('shows a file write as path, new text and removed lines; anything else stays raw', async () => {
    const { fileChange } = await import('./approvals.js');
    const target = { path: '/h/a.md', change: 'replace', removed: 'old', removedLines: 1 };
    expect(fileChange({ args: { content: 'new' }, resolvedScope: target })).toEqual({
      ...target,
      content: 'new',
    });
    expect(fileChange({ args: {}, resolvedScope: target })).toBeUndefined();
    expect(fileChange({ args: { content: 'x' }, resolvedScope: ['a.txt'] })).toBeUndefined();
    expect(fileChange({ args: { content: 'x' }, resolvedScope: null })).toBeUndefined();
  });

  it('notes fast risky approvals once, after the third', () => {
    const m = new DecisionMeter();
    expect(m.record('Destructive', 'approve', 0, 500)).toBe(false);
    expect(m.record('Write', 'approve', 0, 100)).toBe(false);
    expect(m.record('Destructive', 'reject', 0, 100)).toBe(false);
    expect(m.record('External', 'approve', 0, 1999)).toBe(false);
    expect(m.record('Destructive', 'approve', 0, 300)).toBe(true);
    expect(m.record('Destructive', 'approve', 0, 300)).toBe(false);
    expect(m.record('Financial', 'approve', 0, 5000)).toBe(false);
  });
});

describe('activity rows (PLAN 16.5)', async () => {
  const { describeActivity } = await import('./activity.js');
  const row = (eventType: string, payload: Record<string, string | number | boolean>) => ({
    id: 'r',
    correlationId: 'c',
    eventType,
    payload,
    createdAt: '2026-12-31T12:41:07Z',
  });

  it('shows tool calls with class, taint and outcome tone', () => {
    const r = describeActivity(
      row('tool.call', {
        tool: 'filesystem.list',
        class: 'Read',
        decision: 'allow',
        outcome: 'ok',
        tainted: true,
      }),
    );
    expect(r.detail).toBe('filesystem.list (Read) · tainted');
    expect(r.decision).toBe('allow · ok');
    expect(r.tone).toBe('ok');
    expect(describeActivity(row('tool.call', { outcome: 'denied' })).tone).toBe('blocked');
  });

  it('marks disabled definitions and shortens ids', () => {
    expect(
      describeActivity(row('tool.definition', { tool: 't', status: 'disabled', hash: 'ab' })).tone,
    ).toBe('blocked');
    const m = describeActivity(row('memory.delete', { entryId: '0123456789abcdef' }));
    expect(m.detail).toBe('entryId=01234567');
  });
});

describe('Memory Center helpers (PLAN 16.3)', async () => {
  const { countsByScope, deleteWarning, inScope, scopeName } = await import('./memory-center.js');
  const entry = (id: string, scopeId: string | null) => ({
    id,
    profileId: 'p',
    scopeId,
    memoryType: 'semantic' as const,
    content: id,
    sensitivity: 'normal' as const,
    confirmed: true,
    originTainted: false,
    validFrom: '',
    validUntil: null,
    supersededBy: null,
    createdAt: '',
  });
  const entries = [entry('a', null), entry('b', 's1'), entry('c', 's1')];

  it('counts entries per scope and filters by scope, global and all', () => {
    const counts = countsByScope(entries);
    expect(counts.get(null)).toBe(1);
    expect(counts.get('s1')).toBe(2);
    expect(inScope(entries, undefined)).toHaveLength(3);
    expect(inScope(entries, null).map((e) => e.id)).toEqual(['a']);
    expect(inScope(entries, 's1').map((e) => e.id)).toEqual(['b', 'c']);
  });

  it('names scopes and states what a delete removes, including backups', () => {
    const scopes = [{ id: 's1', profileId: 'p', name: 'Mell', createdAt: '' }];
    expect(scopeName(scopes, null)).toBe('global');
    expect(scopeName(scopes, 's1')).toBe('Mell');
    expect(deleteWarning({ content: 'Uses PG 17' })).toMatch(/earlier versions.*three months/);
  });
});

describe('active profile (ADR 0019)', () => {
  it('uses the stored profile if it exists, else personal', async () => {
    const { pickProfile } = await import('./profile.js');
    const profiles = [
      { id: 'w', name: 'work' },
      { id: 'p', name: 'personal' },
    ] as unknown as Parameters<typeof pickProfile>[0];
    expect(pickProfile(profiles, 'work')?.id).toBe('w');
    expect(pickProfile(profiles, 'gone')?.id).toBe('p');
    expect(pickProfile([], 'work')).toBeUndefined();
  });
});
