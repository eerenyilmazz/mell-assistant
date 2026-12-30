import { StreamEvent } from '@mell/contracts';

/**
 * Incremental parser for `text/event-stream`. Feed it text as it arrives; it returns the events
 * of every complete frame. Comments (`:` lines), unknown event names and frames that do not
 * match the contract are ignored: events are additive and clients skip what they do not know
 * (docs/api/conventions.md section 7).
 */
export class SseParser {
  private buffer = '';

  push(chunk: string): StreamEvent[] {
    this.buffer += chunk.replaceAll('\r\n', '\n');
    const events: StreamEvent[] = [];
    let end: number;
    while ((end = this.buffer.indexOf('\n\n')) >= 0) {
      const frame = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 2);
      const event = parseFrame(frame);
      if (event !== undefined) events.push(event);
    }
    return events;
  }
}

function parseFrame(frame: string): StreamEvent | undefined {
  let name = '';
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('event:')) name = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (name === '' || data.length === 0) return undefined;
  try {
    const payload = JSON.parse(data.join('\n')) as unknown;
    const parsed = StreamEvent.safeParse({ event: name, data: payload });
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** Reads a fetch response body as events until it ends or the signal aborts. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const parser = new SseParser();
  const decoder = new TextDecoder();
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield* parser.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    reader.releaseLock();
  }
}
