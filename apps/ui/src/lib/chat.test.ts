import { describe, expect, it } from 'vitest';
import type { StreamEvent } from '@mell/contracts';
import type { MellApi } from './api.js';
import { ChatState } from './chat.svelte.js';

const base = { turnId: 't1', correlationId: 'c1', schemaVersion: 1 } as const;

function fakeApi(events: StreamEvent[], deleted: string[], failDelete = false): MellApi {
  return {
    send: async function* () {
      for (const e of events) {
        await Promise.resolve();
        yield e;
      }
    },
    deleteMemory: (id: string) => {
      if (failDelete) return Promise.reject(new Error('offline'));
      deleted.push(id);
      return Promise.resolve();
    },
  } as unknown as MellApi;
}

const done: StreamEvent = {
  event: 'turn.completed',
  data: { ...base, usage: { inputTokens: 1, outputTokens: 1 }, durationMs: 5, replayed: false },
};

describe('memory in the chat (PLAN 16.2, J2, J3)', () => {
  it('shows the save receipt and the memory used; Undo deletes the entry', async () => {
    const deleted: string[] = [];
    const chat = new ChatState(
      fakeApi(
        [
          { event: 'turn.started', data: { ...base, model: 'm' } },
          {
            event: 'memory.saved',
            data: { ...base, entryId: 'e1', content: 'Postgres 16', confirmed: true },
          },
          { event: 'context.ready', data: { ...base, memoryIds: ['e0'], tainted: false } },
          done,
        ],
        deleted,
      ),
    );
    await chat.send('conv', 'Postgres 16, bunu hatırla');
    const ex = chat.exchanges[0];
    expect(ex?.saved).toEqual({
      entryId: 'e1',
      content: 'Postgres 16',
      confirmed: true,
      undone: false,
    });
    expect(ex?.memoryIds).toEqual(['e0']);
    if (ex === undefined) return;
    await chat.undoSaved(ex);
    expect(deleted).toEqual(['e1']);
    expect(ex.saved?.undone).toBe(true);
  });

  it('a forget proposal deletes nothing until one entry is confirmed', async () => {
    const deleted: string[] = [];
    const chat = new ChatState(
      fakeApi(
        [
          {
            event: 'memory.forget_proposed',
            data: {
              ...base,
              entries: [
                { id: 'a', content: 'x' },
                { id: 'b', content: 'y' },
              ],
            },
          },
          done,
        ],
        deleted,
      ),
    );
    await chat.send('conv', 'bunu unut');
    const ex = chat.exchanges[0];
    if (ex === undefined) throw new Error('no exchange');
    expect(deleted).toEqual([]);
    await chat.forgetEntry(ex, 'b');
    expect(deleted).toEqual(['b']);
    expect(ex.forget?.map((e) => e.deleted)).toEqual([false, true]);
  });

  it('a failed delete keeps the entry and says so', async () => {
    const chat = new ChatState(
      fakeApi(
        [
          {
            event: 'memory.forget_proposed',
            data: { ...base, entries: [{ id: 'a', content: 'x' }] },
          },
          done,
        ],
        [],
        true,
      ),
    );
    await chat.send('conv', 'unut');
    const ex = chat.exchanges[0];
    if (ex === undefined) throw new Error('no exchange');
    await chat.forgetEntry(ex, 'a');
    expect(ex.forget?.[0]?.deleted).toBe(false);
    expect(ex.memoryError).toMatch(/Could not change memory/);
  });
});

describe('tool receipts (PLAN 16.2)', () => {
  it('track each call from running to its final status and the turn taint', async () => {
    const call = (callId: string, tool: string): StreamEvent => ({
      event: 'tool.proposed',
      data: { ...base, callId, tool },
    });
    const chat = new ChatState(
      fakeApi(
        [
          call('1', 'filesystem.list'),
          {
            event: 'tool.completed',
            data: { ...base, callId: '1', tool: 'filesystem.list', status: 'ok', tainted: true },
          },
          call('2', 'filesystem.delete'),
          {
            event: 'tool.completed',
            data: {
              ...base,
              callId: '2',
              tool: 'filesystem.delete',
              status: 'blocked',
              tainted: true,
            },
          },
          call('3', 'apps.open'),
          {
            event: 'approval.required',
            data: { ...base, callId: '3', tool: 'apps.open', approvalId: 'a', expiresAt: 'x' },
          },
          done,
        ],
        [],
      ),
    );
    await chat.send('conv', 'list and delete');
    const ex = chat.exchanges[0];
    expect(ex?.tools?.map((t) => t.status)).toEqual(['ok', 'blocked', 'waiting']);
    expect(ex?.tainted).toBe(true);
  });
});

describe('approved call in the chat (PLAN 9.4)', () => {
  it('sends the approval id with the follow-up message', async () => {
    const bodies: unknown[] = [];
    const api = {
      send: async function* (_c: string, text: string, _s: AbortSignal, approvalId?: string) {
        await Promise.resolve();
        bodies.push({ text, approvalId });
        yield done;
      },
    } as unknown as MellApi;
    const chat = new ChatState(api);
    await chat.send('conv', 'Approved: filesystem.delete', 'appr-1');
    expect(bodies).toEqual([{ text: 'Approved: filesystem.delete', approvalId: 'appr-1' }]);
  });
});

describe('approval push (api conventions 7)', () => {
  it('an approval.required event bumps the signal the panel listens to', async () => {
    const chat = new ChatState(
      fakeApi(
        [
          { event: 'tool.proposed', data: { ...base, callId: '1', tool: 'apps.open' } },
          {
            event: 'approval.required',
            data: { ...base, callId: '1', tool: 'apps.open', approvalId: 'a', expiresAt: 'x' },
          },
          done,
        ],
        [],
      ),
    );
    expect(chat.approvalSignal).toBe(0);
    await chat.send('conv', 'aç');
    expect(chat.approvalSignal).toBe(1);
  });
});

describe('update approval order (ADR 0027)', () => {
  it('a failed preflight stops the install', async () => {
    const { approveUpdate } = await import('./desktop.js');
    const steps: string[] = [];
    await expect(
      approveUpdate(() => {
        steps.push('preflight');
        return Promise.reject(new Error('A turn is still running'));
      }),
    ).rejects.toThrow(/still running/);
    expect(steps).toEqual(['preflight']);
  });
});
