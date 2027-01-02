import { randomUUID } from 'node:crypto';
import type {
  ApprovalResponse,
  ApprovedCallResponse,
  ToolResponse,
  ToolServerStatusResponse,
} from '@mell/contracts';
import type { ActivityLog } from '../../activity/domain/activity.js';
import { ApiError } from '../../common/api-error.js';
import {
  APPROVAL_TTL_MS,
  sha256,
  type ApprovalRepository,
  type Binding,
} from '../../approvals/domain/approval.js';
import {
  TOOL_POLICIES,
  decide,
  taintAfter,
  type ToolPolicy,
  type TurnState,
} from '../../policy/domain/permission-engine.js';
import { definitionHash, nextStatus, type ToolDefinition } from '../domain/tool-definition.js';
import type { ToolRepository } from '../domain/tool-repository.js';
import { resultText } from './tool-result.js';

/**
 * What the gate tells a server about a call, outside the arguments the model wrote: ask for the
 * exact target without acting, or act on the target the call is bound to (PLAN 9.4).
 */
export interface ToolCallMeta {
  readonly 'mell/target'?: true;
  readonly 'mell/approved'?: Readonly<Record<string, unknown>>;
}

/** A connected MCP server, as the catalog sees it. */
export interface ToolServer {
  listDefinitions(): Promise<ToolDefinition[]>;
  /** `profileId` picks the profile's own server where there is one (ADR 0019). */
  call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    profileId?: string,
    meta?: ToolCallMeta,
  ): Promise<unknown>;
  /** The server's health when it is supervised. */
  status?(): ToolServerStatusResponse | undefined;
}

/**
 * The concrete targets of a call as shown to the user (e.g. file paths with size and mtime).
 * Recomputed right before execution; any difference aborts (PLAN 9.4, SEC-04).
 */
export type ScopeResolver = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export interface ToolsApi {
  list(): Promise<ToolResponse[]>;
  approve(id: string, hash: string): Promise<ToolResponse>;
  runApproved(approvalId: string, signal: AbortSignal): Promise<ApprovedCallResponse>;
  serverStatus(): ToolServerStatusResponse;
}

export type CallOutcome =
  | { readonly kind: 'result'; readonly value: unknown }
  | {
      readonly kind: 'approval_required';
      readonly approval: ApprovalResponse;
      /** Set when an earlier approval no longer matched what would run. */
      readonly mismatch?: readonly (keyof Binding)[];
    };

export interface CatalogOptions {
  readonly deviceName?: string;
  readonly approvals?: ApprovalRepository;
  readonly resolveScope?: ScopeResolver;
  /** The policies in force; a function so pack changes apply to the next call (PLAN 6.3). */
  readonly policies?:
    | Readonly<Record<string, ToolPolicy>>
    | ((profileId?: string) => Readonly<Record<string, ToolPolicy>>);
  readonly onMismatch?: (approvalId: string, fields: readonly (keyof Binding)[]) => void;
  readonly activity?: ActivityLog;
}

const isRefusal = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && (value as { isError?: unknown }).isError === true;

const targetOf = (value: unknown): Record<string, unknown> | undefined => {
  const t = (value as { structuredContent?: unknown } | null | undefined)?.structuredContent;
  return typeof t === 'object' && t !== null ? (t as Record<string, unknown>) : undefined;
};

/** MCP client integration, definition pinning (PLAN 9.6) and the gate every tool call passes. */
export class ToolCatalog implements ToolsApi {
  /** Hash of each tool as offered in the current session, by name. */
  private offered = new Map<string, string>();
  private definitions = new Map<string, ToolDefinition>();
  private deviceId: string | undefined;

  constructor(
    private readonly repo: ToolRepository,
    private readonly server?: ToolServer,
    private readonly opts: CatalogOptions = {},
  ) {}

  /** On every (re)connect: hash what the server offers and move each tool through 9.6. */
  async sync(): Promise<void> {
    if (this.server === undefined) return;
    const deviceId = await this.repo.ensureDevice(this.opts.deviceName ?? 'host');
    const stored = new Map((await this.repo.stored(deviceId)).map((t) => [t.name, t]));
    const offered = new Map<string, string>();
    const definitions = new Map<string, ToolDefinition>();
    for (const def of await this.server.listDefinitions()) {
      const hash = definitionHash(def);
      offered.set(def.name, hash);
      definitions.set(def.name, def);
      const before = stored.get(def.name);
      const status = nextStatus(before, hash);
      await this.repo.record(deviceId, def, hash, status);
      if (before?.status !== status) {
        await this.opts.activity?.record('tool.definition', {
          tool: def.name,
          status,
          hash: hash.slice(0, 16),
        });
      }
    }
    this.offered = offered;
    this.definitions = definitions;
    this.deviceId = deviceId;
  }

  private policies(profileId?: string): Readonly<Record<string, ToolPolicy>> {
    const p = this.opts.policies ?? TOOL_POLICIES;
    return typeof p === 'function' ? p(profileId) : p;
  }

  /** Definitions the model may see: active, exactly as approved (PLAN 9.6), and with a policy. */
  async activeDefinitions(profileId?: string): Promise<ToolDefinition[]> {
    if (this.deviceId === undefined) return [];
    const active = (await this.repo.stored(this.deviceId)).filter(
      (t) =>
        t.status === 'active' &&
        t.definitionHash === this.offered.get(t.name) &&
        // A tool of a disabled pack has no policy and is not offered.
        this.policies(profileId)[t.name] !== undefined,
    );
    return active.flatMap((t) => {
      const def = this.definitions.get(t.name);
      return def === undefined ? [] : [def];
    });
  }

  list(): Promise<ToolResponse[]> {
    return this.repo.list();
  }

  /** The server's health when it is supervised; `none` without a tool server. */
  serverStatus(): ToolServerStatusResponse {
    if (this.server === undefined) return { state: 'none', restarts: 0, since: null };
    return this.server.status?.() ?? { state: 'up', restarts: 0, since: null };
  }

  async approve(id: string, hash: string): Promise<ToolResponse> {
    const tool = await this.repo.approve(id, hash);
    if (tool !== undefined) return tool;
    if (!(await this.repo.exists(id))) throw new ApiError(404, 'NOT_FOUND', 'No such tool.');
    throw new ApiError(
      409,
      'APPROVAL_BINDING_MISMATCH',
      'The definition changed since it was shown; review it again.',
    );
  }

  /**
   * The only way a tool runs. The pinned definition must match the session, the Permission
   * Engine must allow the call, or an approval bound to exactly this call must be consumed.
   * The result taints the turn unless the tool is structured-only (PLAN 9.3).
   */
  async call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    turn: TurnState,
    approvalId?: string,
  ): Promise<CallOutcome> {
    const server = this.server;
    const deviceId = this.deviceId;
    if (server === undefined || deviceId === undefined) {
      throw new ApiError(403, 'POLICY_DENIED', 'No tool server is connected.');
    }
    const offeredHash = this.offered.get(name);
    const stored = (await this.repo.stored(deviceId)).find((t) => t.name === name);
    if (
      offeredHash === undefined ||
      stored?.status !== 'active' ||
      stored.definitionHash !== offeredHash
    ) {
      throw new ApiError(403, 'POLICY_DENIED', `Tool ${name} is not approved.`);
    }

    const policies = this.policies(turn.profileId);
    const actionClass = policies[name]?.actionClass ?? 'Destructive';
    const log = (decisionKind: string, outcome: string) =>
      this.opts.activity?.record('tool.call', {
        tool: name,
        class: actionClass,
        decision: decisionKind,
        outcome,
        tainted: turn.tainted,
      });
    const decision = decide(name, args, turn, policies);
    if (decision.kind === 'block') {
      await log('block', 'denied');
      throw new ApiError(403, 'POLICY_DENIED', `${name}: ${decision.reason}.`);
    }
    // A bound tool first says what it would touch; that is what the user sees and approves, and
    // the device compares it once more as it acts. A refusal here needs no approval.
    let target: Readonly<Record<string, unknown>> | undefined;
    if (policies[name]?.boundTarget === true) {
      const resolved = await server
        .call(name, args, signal, turn.profileId, { 'mell/target': true })
        .catch(async (e: unknown) => {
          await log(decision.kind, 'error');
          throw e;
        });
      if (isRefusal(resolved)) {
        await log(decision.kind, 'refused');
        taintAfter(name, turn, policies);
        return { kind: 'result', value: resolved };
      }
      target = targetOf(resolved);
      if (target === undefined) {
        await log(decision.kind, 'error');
        throw new ApiError(403, 'POLICY_DENIED', `${name}: its target is unknown.`);
      }
    }
    // A call made with an approval always consumes it, even if policy would now allow the call
    // without one: an approval is single-use whatever happened in between (PLAN 9.4).
    if (decision.kind === 'ask' || approvalId !== undefined) {
      const reason = decision.kind === 'ask' ? decision.reason : 'approved call';
      const approvals = this.opts.approvals;
      if (approvals === undefined) {
        throw new ApiError(403, 'POLICY_DENIED', `${name}: ${reason}.`);
      }
      const scope =
        target ?? (await (this.opts.resolveScope ?? ((_n, a) => Promise.resolve(a)))(name, args));
      const binding: Binding = {
        toolDefinitionHash: offeredHash,
        canonicalArgsHash: sha256(args),
        scopeHash: sha256(scope),
      };
      const ask = (mismatch?: readonly (keyof Binding)[]) =>
        approvals
          .create({
            toolDefinitionId: stored.id,
            deviceId,
            correlationId: randomUUID(),
            toolName: name,
            actionClass,
            args,
            resolvedScope: scope,
            reason,
            tainted: turn.tainted,
            ...(turn.profileId === undefined ? {} : { profileId: turn.profileId }),
            binding,
            expiresAt: new Date(Date.now() + APPROVAL_TTL_MS),
          })
          .then(async (approval): Promise<CallOutcome> => {
            await this.opts.activity?.record('approval.created', {
              approvalId: approval.id,
              tool: name,
              class: actionClass,
              tainted: turn.tainted,
            });
            return mismatch === undefined
              ? { kind: 'approval_required', approval }
              : { kind: 'approval_required', approval, mismatch };
          });
      if (approvalId === undefined) return ask();

      const consumed = await approvals.consume(approvalId, binding);
      switch (consumed.kind) {
        case 'mismatch':
          this.opts.onMismatch?.(approvalId, consumed.fields);
          await this.opts.activity?.record('approval.binding_mismatch', {
            approvalId,
            fields: consumed.fields,
          });
          return ask(consumed.fields);
        case 'expired':
          throw new ApiError(409, 'APPROVAL_EXPIRED', 'The approval expired.');
        case 'missing':
        case 'not-approved':
          throw new ApiError(409, 'APPROVAL_CONSUMED', 'The approval is not usable.');
        case 'ok':
          if (consumed.toolName !== name) {
            throw new ApiError(409, 'APPROVAL_BINDING_MISMATCH', 'Approval is for another tool.');
          }
          await this.opts.activity?.record('approval.consumed', { approvalId });
      }
    }

    let value: unknown;
    try {
      value = await server.call(
        name,
        args,
        signal,
        turn.profileId,
        target === undefined ? undefined : { 'mell/approved': target },
      );
    } catch (e) {
      await log(decision.kind, 'error');
      throw e;
    }
    // The server refused (e.g. a path outside the allowed roots): logged as refused, not ok.
    await log(decision.kind, isRefusal(value) ? 'refused' : 'ok');
    taintAfter(name, turn, policies);
    return { kind: 'result', value };
  }

  /**
   * Runs the call an approval was given for, once (PLAN 9.4). The same gate as in a turn runs
   * again: pinning, policy, and the binding check against the scope as it is now. A change asks
   * for a new approval instead of running.
   */
  async runApproved(approvalId: string, signal: AbortSignal): Promise<ApprovedCallResponse> {
    const approved = await this.opts.approvals?.approved(approvalId);
    if (approved === undefined) {
      throw new ApiError(
        409,
        'APPROVAL_CONSUMED',
        'The approval is not approved or no longer usable.',
      );
    }
    // The policies of the profile the call was asked in (ADR 0019).
    const turn: TurnState = {
      tainted: approved.tainted,
      preApproved: new Set(),
      ...(approved.profileId === null ? {} : { profileId: approved.profileId }),
    };
    const outcome = await this.call(approved.toolName, approved.args, signal, turn, approvalId);
    if (outcome.kind === 'approval_required') {
      return {
        status: 'approval_required',
        tool: approved.toolName,
        approvalId: outcome.approval.id,
        changed: [...(outcome.mismatch ?? [])],
      };
    }
    const { content, refused } = resultText(outcome.value);
    return {
      status: refused ? 'refused' : 'ok',
      tool: approved.toolName,
      content,
      tainted: turn.tainted,
    };
  }
}
