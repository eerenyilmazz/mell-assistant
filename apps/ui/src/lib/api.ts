import type {
  ActivityResponse,
  ApprovalResponse,
  ConversationResponse,
  MessageResponse,
  ModelResponse,
  Profile,
  ProviderResponse,
  ProblemDetails,
  SessionCreateResponse,
  StreamEvent,
} from '@mell/contracts';
import { readEvents } from './sse.js';

/** A failed API call, carrying the problem body (docs/api/conventions.md section 4). */
export class ApiProblem extends Error {
  constructor(
    readonly status: number,
    readonly problem: ProblemDetails | undefined,
  ) {
    super(problem?.code ?? `HTTP ${String(status)}`);
  }
}

/**
 * Talks to the backend with the session cookie, `X-CSRF-Token` and a fresh `Idempotency-Key`
 * on every POST. The session id itself is an HttpOnly cookie the page cannot read.
 */
export class MellApi {
  private csrf: string | undefined;

  constructor(
    private readonly fetcher: typeof fetch = (...args) => fetch(...args),
    private readonly base = '',
  ) {}

  get signedIn(): boolean {
    return this.csrf !== undefined;
  }

  async login(launchToken: string): Promise<void> {
    const res = await this.fetcher(`${this.base}/api/session`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
      body: JSON.stringify({ launchToken }),
    });
    if (!res.ok) throw await this.problem(res);
    this.csrf = ((await res.json()) as SessionCreateResponse).csrfToken;
  }

  /** After a page reload: pick the session cookie back up. False when there is none. */
  async resume(): Promise<boolean> {
    const res = await this.fetcher(`${this.base}/api/session`, { credentials: 'include' });
    if (!res.ok) return false;
    this.csrf = ((await res.json()) as SessionCreateResponse).csrfToken;
    return true;
  }

  profiles(): Promise<Profile[]> {
    return this.list<Profile>('/api/profiles');
  }

  models(): Promise<ModelResponse[]> {
    return this.list<ModelResponse>('/api/ai/models');
  }

  providers(): Promise<ProviderResponse[]> {
    return this.list<ProviderResponse>('/api/ai/providers');
  }

  createModel(providerId: string, name: string): Promise<ModelResponse> {
    return this.post<ModelResponse>('/api/ai/models', { providerId, name });
  }

  messages(conversationId: string): Promise<MessageResponse[]> {
    return this.list<MessageResponse>(`/api/conversations/${conversationId}/messages`);
  }

  conversations(): Promise<ConversationResponse[]> {
    return this.list<ConversationResponse>('/api/conversations');
  }

  createConversation(profileId: string, modelId: string): Promise<ConversationResponse> {
    return this.post<ConversationResponse>('/api/conversations', { profileId, modelId });
  }

  /** Streams a turn. Yields contract events; the caller can abort with `signal`. */
  async *send(
    conversationId: string,
    content: string,
    signal?: AbortSignal,
  ): AsyncGenerator<StreamEvent> {
    const res = await this.request(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: { content },
      signal,
    });
    if (res.body === null) return;
    yield* readEvents(res.body);
  }

  activity(type?: string): Promise<ActivityResponse[]> {
    const q = type === undefined ? '' : `&type=${encodeURIComponent(type)}`;
    return this.list<ActivityResponse>(`/api/activity?limit=200${q}`);
  }

  pendingApprovals(): Promise<ApprovalResponse[]> {
    return this.list<ApprovalResponse>('/api/approvals/pending');
  }

  decideApproval(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse> {
    return this.post<ApprovalResponse>(`/api/approvals/${id}/decision`, { decision });
  }

  async cancel(turnId: string): Promise<void> {
    await this.post(`/api/turns/${turnId}/cancellation`, {});
  }

  private async list<T>(path: string): Promise<T[]> {
    const res = await this.request(path, { method: 'GET' });
    return ((await res.json()) as { items: T[] }).items;
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const res = await this.request(path, { method: 'POST', body });
    return (res.status === 202 || res.status === 204 ? undefined : await res.json()) as T;
  }

  private async request(
    path: string,
    opts: { method: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal | undefined },
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (opts.method === 'POST') {
      headers['content-type'] = 'application/json';
      headers['idempotency-key'] = crypto.randomUUID();
      if (this.csrf !== undefined) headers['x-csrf-token'] = this.csrf;
    }
    const res = await this.fetcher(`${this.base}${path}`, {
      method: opts.method,
      credentials: 'include',
      headers,
      ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
      ...(opts.signal === undefined ? {} : { signal: opts.signal }),
    });
    if (!res.ok) throw await this.problem(res);
    return res;
  }

  private async problem(res: Response): Promise<ApiProblem> {
    const body = (await res.json().catch(() => undefined)) as ProblemDetails | undefined;
    return new ApiProblem(res.status, body);
  }
}
