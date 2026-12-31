import type {
  ActivityResponse,
  CreateMemoryEntryRequest,
  MemoryEntryResponse,
  MemoryExportResponse,
  MemoryScopeResponse,
  ApprovalResponse,
  ConversationResponse,
  MessageResponse,
  ModelResponse,
  Profile,
  ProviderResponse,
  ProblemDetails,
  SessionCreateResponse,
  StreamEvent,
  ApprovedCallResponse,
  CreateProviderRequest,
  SpendSummary,
  PackResponse,
  ToolServerStatusResponse,
  TranscriptionResponse,
  VoiceStatusResponse,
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

  createProvider(input: CreateProviderRequest): Promise<ProviderResponse> {
    return this.post<ProviderResponse>('/api/ai/providers', input);
  }

  /** Write-only: the key is sent once and never read back. */
  async setProviderKey(id: string, key: string): Promise<void> {
    await this.request(`/api/ai/providers/${id}/key`, { method: 'PUT', body: { key } });
  }

  async deleteProviderKey(id: string): Promise<void> {
    await this.request(`/api/ai/providers/${id}/key`, { method: 'DELETE' });
  }

  createModel(
    providerId: string,
    name: string,
    prices?: { inputUsdPerMTok: number; outputUsdPerMTok: number },
  ): Promise<ModelResponse> {
    return this.post<ModelResponse>('/api/ai/models', { providerId, name, ...prices });
  }

  /** Voice loop v0 (PLAN 11.1). */
  async voiceStatus(): Promise<VoiceStatusResponse> {
    const res = await this.request('/api/voice/status', { method: 'GET' });
    return (await res.json()) as VoiceStatusResponse;
  }

  async transcribe(audio: Blob): Promise<TranscriptionResponse> {
    const res = await this.request('/api/voice/transcriptions', { method: 'POST', raw: audio });
    return (await res.json()) as TranscriptionResponse;
  }

  async speak(text: string): Promise<Blob> {
    const res = await this.request('/api/voice/speech', { method: 'POST', body: { text } });
    return res.blob();
  }

  /** Before an update: waits for running turns, takes the backup snapshot (ADR 0027). */
  updatePreflight(): Promise<{ snapshotAt: string }> {
    return this.post<{ snapshotAt: string }>('/api/updates/preflight', {});
  }

  /** Health of the device tool server (PLAN 15, Phase 3). */
  async toolStatus(): Promise<ToolServerStatusResponse> {
    const res = await this.request('/api/tools/status', { method: 'GET' });
    return (await res.json()) as ToolServerStatusResponse;
  }

  /** Capability packs (PLAN 6.3). */
  packs(profileId: string): Promise<PackResponse[]> {
    return this.list<PackResponse>(`/api/packs?profileId=${profileId}`);
  }

  async setPackState(
    profileId: string,
    name: string,
    enabled: boolean,
    preApproved: boolean,
  ): Promise<PackResponse> {
    const res = await this.request(`/api/packs/${name}/state`, {
      method: 'PUT',
      body: { profileId, enabled, preApproved },
    });
    return (await res.json()) as PackResponse;
  }

  /** This month's cloud spend per provider (PLAN 12.7). */
  spend(): Promise<SpendSummary[]> {
    return this.list<SpendSummary>('/api/ai/spend');
  }

  async setProviderCap(id: string, monthlyCapUsd: number | null): Promise<void> {
    await this.request(`/api/ai/providers/${id}/cap`, { method: 'PUT', body: { monthlyCapUsd } });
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
    approvalId?: string,
  ): AsyncGenerator<StreamEvent> {
    const res = await this.request(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: approvalId === undefined ? { content } : { content, approvalId },
      signal,
    });
    if (res.body === null) return;
    yield* readEvents(res.body);
  }

  activity(type?: string): Promise<ActivityResponse[]> {
    const q = type === undefined ? '' : `&type=${encodeURIComponent(type)}`;
    return this.list<ActivityResponse>(`/api/activity?limit=200${q}`);
  }

  memoryScopes(profileId: string): Promise<MemoryScopeResponse[]> {
    return this.list<MemoryScopeResponse>(`/api/memory/scopes?profileId=${profileId}`);
  }

  createMemoryScope(profileId: string, name: string): Promise<MemoryScopeResponse> {
    return this.post<MemoryScopeResponse>('/api/memory/scopes', { profileId, name });
  }

  memoryEntries(
    profileId: string,
    status: 'current' | 'candidate' | 'superseded',
  ): Promise<MemoryEntryResponse[]> {
    return this.list<MemoryEntryResponse>(
      `/api/memory/entries?profileId=${profileId}&status=${status}`,
    );
  }

  searchMemory(profileId: string, q: string): Promise<MemoryEntryResponse[]> {
    return this.list<MemoryEntryResponse>(
      `/api/memory/search?profileId=${profileId}&q=${encodeURIComponent(q)}`,
    );
  }

  createMemory(input: CreateMemoryEntryRequest): Promise<MemoryEntryResponse> {
    return this.post<MemoryEntryResponse>('/api/memory/entries', input);
  }

  supersedeMemory(id: string, content: string): Promise<MemoryEntryResponse> {
    return this.post<MemoryEntryResponse>(`/api/memory/entries/${id}/supersession`, { content });
  }

  confirmMemory(id: string): Promise<MemoryEntryResponse> {
    return this.post<MemoryEntryResponse>(`/api/memory/entries/${id}/confirmation`, {});
  }

  async deleteMemory(id: string): Promise<void> {
    await this.request(`/api/memory/entries/${id}`, { method: 'DELETE' });
  }

  async exportMemory(
    profileId: string,
    format: 'json' | 'markdown',
  ): Promise<MemoryExportResponse> {
    const res = await this.request(`/api/memory/export?profileId=${profileId}&format=${format}`, {
      method: 'GET',
    });
    return (await res.json()) as MemoryExportResponse;
  }

  pendingApprovals(): Promise<ApprovalResponse[]> {
    return this.list<ApprovalResponse>('/api/approvals/pending');
  }

  decideApproval(id: string, decision: 'approve' | 'reject'): Promise<ApprovalResponse> {
    return this.post<ApprovalResponse>(`/api/approvals/${id}/decision`, { decision });
  }

  /** Runs the approved call once; a changed target returns a new approval instead (PLAN 9.4). */
  runApproval(id: string): Promise<ApprovedCallResponse> {
    return this.post<ApprovedCallResponse>(`/api/approvals/${id}/execution`, {});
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
    opts: {
      method: 'GET' | 'POST' | 'PUT' | 'DELETE';
      body?: unknown;
      /** A binary body (push-to-talk WAV), sent as is with its own type. */
      raw?: Blob;
      signal?: AbortSignal | undefined;
    },
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (opts.method === 'POST' || opts.method === 'PUT') {
      headers['content-type'] = opts.raw === undefined ? 'application/json' : opts.raw.type;
      headers['idempotency-key'] = crypto.randomUUID();
    }
    // Every mutating request carries the CSRF token (DELETE as well as POST).
    if (opts.method !== 'GET' && this.csrf !== undefined) headers['x-csrf-token'] = this.csrf;
    const res = await this.fetcher(`${this.base}${path}`, {
      method: opts.method,
      credentials: 'include',
      headers,
      ...(opts.raw !== undefined
        ? { body: opts.raw }
        : opts.body === undefined
          ? {}
          : { body: JSON.stringify(opts.body) }),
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
