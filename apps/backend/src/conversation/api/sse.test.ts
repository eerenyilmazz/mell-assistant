import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StreamEvent } from '@mell/contracts';
import { ApiError } from '../../common/api-error.js';
import { UI_ORIGIN, startListeningApp } from '../../testing.js';
import type { TurnEvent, TurnInput } from '../application/turn-orchestrator.js';
import type { TurnRunner } from '../application/turn-runner.js';

const CONVERSATION = '0193a1c2-0000-7000-8000-000000000001';
const TURN = '0193a1c2-0000-7000-8000-0000000000aa';
const KEY = '0193a1c2-0000-7000-8000-0000000000bb';
const usage = { inputTokens: 3, outputTokens: 2 };

const started: TurnEvent = { type: 'turn.started', turnId: TURN, model: 'm' };
const completed: TurnEvent = {
  type: 'turn.completed',
  turnId: TURN,
  replayed: false,
  usage,
  durationMs: 5,
};

function runnerOf(
  body: (input: TurnInput, signal: AbortSignal) => AsyncGenerator<TurnEvent>,
): TurnRunner {
  return { run: body };
}

const untilAborted = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) resolve();
    signal.addEventListener('abort', () => {
      resolve();
    });
  });

async function post(
  app: { base: string },
  session: { cookie: string; csrf: string },
  path: string,
  body: unknown,
  headers: Record<string, string> = { 'idempotency-key': KEY },
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(`${app.base}${path}`, {
    method: 'POST',
    headers: {
      origin: UI_ORIGIN,
      cookie: session.cookie,
      'x-csrf-token': session.csrf,
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
    ...(signal === undefined ? {} : { signal }),
  });
}

function parseSse(text: string): { id: string; event: string; data: unknown }[] {
  return text
    .split('\n\n')
    .filter((f) => f.trim() !== '' && !f.startsWith(':'))
    .map((frame) => {
      const field = (name: string): string =>
        frame
          .split('\n')
          .find((l) => l.startsWith(`${name}: `))
          ?.slice(name.length + 2) ?? '';
      return { id: field('id'), event: field('event'), data: JSON.parse(field('data')) as unknown };
    });
}

test('the turn streams as SSE with monotonic ids and contract-valid events', async () => {
  const runner = runnerOf(async function* (input) {
    assert.equal(input.idempotencyKey, KEY);
    assert.equal(input.content, 'Selam');
    yield started;
    yield { type: 'delta', turnId: TURN, text: 'Mer' };
    yield { type: 'delta', turnId: TURN, text: 'haba' };
    yield completed;
  });
  const app = await startListeningApp({ runner });
  const session = await app.login();
  const res = await post(app, session, `/api/conversations/${CONVERSATION}/messages`, {
    content: 'Selam',
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
  const events = parseSse(await res.text());
  assert.deepEqual(
    events.map((e) => e.event),
    ['turn.started', 'message.delta', 'message.delta', 'turn.completed'],
  );
  assert.deepEqual(
    events.map((e) => e.id),
    ['1', '2', '3', '4'],
  );
  for (const e of events) assert.ok(StreamEvent.safeParse(e).success, e.event);
  await app.close();
});

test('an intake error is an ordinary problem response, not a stream', async () => {
  const runner = runnerOf(async function* () {
    throw new ApiError(409, 'TURN_IN_PROGRESS', 'The turn is in_progress.');
    yield started;
  });
  const app = await startListeningApp({ runner });
  const session = await app.login();
  const res = await post(app, session, `/api/conversations/${CONVERSATION}/messages`, {
    content: 'x',
  });
  assert.equal(res.status, 409);
  assert.match(res.headers.get('content-type') ?? '', /problem\+json/);
  assert.equal(((await res.json()) as { code: string }).code, 'TURN_IN_PROGRESS');
  await app.close();
});

test('request validation: key, body, conversation id and session', async () => {
  const app = await startListeningApp({ runner: runnerOf(async function* () {}) });
  const session = await app.login();
  const path = `/api/conversations/${CONVERSATION}/messages`;
  assert.equal((await post(app, session, path, { content: 'x' }, {})).status, 400, 'no key');
  assert.equal((await post(app, session, path, { content: '' })).status, 400, 'empty body');
  assert.equal(
    (await post(app, session, '/api/conversations/not-a-uuid/messages', { content: 'x' })).status,
    404,
  );
  const anonymous = await fetch(`${app.base}${path}`, {
    method: 'POST',
    headers: { origin: UI_ORIGIN, 'content-type': 'application/json', 'idempotency-key': KEY },
    body: JSON.stringify({ content: 'x' }),
  });
  assert.equal(anonymous.status, 401);
  await app.close();
});

test('a failure after the stream started becomes a turn.failed event', async () => {
  const runner = runnerOf(async function* () {
    yield started;
    throw new Error('internal detail that must not leak');
  });
  const app = await startListeningApp({ runner });
  const session = await app.login();
  const res = await post(app, session, `/api/conversations/${CONVERSATION}/messages`, {
    content: 'x',
  });
  const text = await res.text();
  assert.ok(!text.includes('internal detail'));
  const events = parseSse(text);
  assert.equal(events.at(-1)?.event, 'turn.failed');
  assert.ok(StreamEvent.safeParse(events.at(-1)).success);
  await app.close();
});

test('a client that disconnects cancels the turn', async () => {
  let aborted: Promise<void> = Promise.resolve();
  const runner = runnerOf(async function* (_input, signal) {
    aborted = untilAborted(signal);
    yield started;
    await aborted;
  });
  const app = await startListeningApp({ runner });
  const session = await app.login();
  const client = new AbortController();
  const res = await post(
    app,
    session,
    `/api/conversations/${CONVERSATION}/messages`,
    { content: 'x' },
    { 'idempotency-key': KEY },
    client.signal,
  );
  const reader = res.body?.getReader();
  await reader?.read();
  client.abort();
  await Promise.race([
    aborted,
    new Promise((_, reject) =>
      setTimeout(() => {
        reject(new Error('turn was not cancelled'));
      }, 5000),
    ),
  ]);
  await app.close();
});

test('POST /api/turns/{id}/cancellation stops a running turn; a second call is 409', async () => {
  const runner = runnerOf(async function* (_input, signal) {
    yield started;
    await untilAborted(signal);
    yield { type: 'turn.cancelled', turnId: TURN };
  });
  const app = await startListeningApp({ runner });
  const session = await app.login();
  const res = await post(app, session, `/api/conversations/${CONVERSATION}/messages`, {
    content: 'x',
  });
  const reader = res.body?.getReader();
  await reader?.read();

  const cancel = await post(
    app,
    session,
    `/api/turns/${TURN}/cancellation`,
    {},
    {
      'idempotency-key': '0193a1c2-0000-7000-8000-0000000000cc',
    },
  );
  assert.equal(cancel.status, 202);

  let rest = '';
  const decoder = new TextDecoder();
  for (;;) {
    const chunk = await reader?.read();
    if (chunk === undefined || chunk.done) break;
    rest += decoder.decode(chunk.value);
  }
  assert.ok(rest.includes('event: turn.cancelled'));

  const again = await post(
    app,
    session,
    `/api/turns/${TURN}/cancellation`,
    {},
    {
      'idempotency-key': '0193a1c2-0000-7000-8000-0000000000dd',
    },
  );
  assert.equal(again.status, 409);
  await app.close();
});
