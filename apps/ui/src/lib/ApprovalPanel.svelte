<script lang="ts">
  import type { ApprovalResponse } from '@mell/contracts';
  import { onDestroy, onMount } from 'svelte';
  import { ApiProblem, type MellApi } from './api.js';
  import {
    DecisionMeter,
    canConfirm,
    confirmPhrase,
    fileChange,
    frictionOf,
    scopeLines,
    secondsLeft,
  } from './approvals.js';

  /**
   * `onApproved`: when the chat can continue the conversation, it runs the call in a new turn so
   * the result and Mell's answer appear there; it returns false when no conversation is open.
   */
  let {
    api,
    onApproved,
    signal = 0,
  }: {
    api: MellApi;
    onApproved?: (a: ApprovalResponse) => Promise<boolean>;
    /** Changes when the chat stream reports `approval.required`: reload at once. */
    signal?: number;
  } = $props();

  $effect(() => {
    if (signal > 0) void load();
  });

  let pending = $state<ApprovalResponse[]>([]);
  let typed = $state<Record<string, string>>({});
  let shownAt: Record<string, number> = {};
  let now = $state(Date.now());
  let notice = $state('');
  let error = $state('');
  const meter = new DecisionMeter();
  let timer: ReturnType<typeof setInterval> | undefined;

  async function load(): Promise<void> {
    try {
      pending = await api.pendingApprovals();
      for (const a of pending) shownAt[a.id] ??= Date.now();
      error = '';
    } catch {
      error = 'Could not load pending approvals.';
    }
  }

  async function decide(a: ApprovalResponse, decision: 'approve' | 'reject'): Promise<void> {
    notice = '';
    try {
      await api.decideApproval(a.id, decision);
      if (decision === 'approve' && onApproved !== undefined && (await onApproved(a))) {
        notice = `${a.toolName} approved; the result appears in the chat.`;
      } else if (decision === 'approve') {
        const ran = await api.runApproval(a.id);
        notice =
          ran.status === 'approval_required'
            ? `Nothing ran: ${ran.tool} changed since you approved it (${ran.changed.join(', ')}). Review the new request.`
            : ran.status === 'refused'
              ? `${ran.tool} was refused by the device: ${ran.content.slice(0, 200)}`
              : `${ran.tool} ran.`;
      }
      if (meter.record(a.actionClass, decision, shownAt[a.id] ?? Date.now(), Date.now())) {
        notice +=
          (notice === '' ? '' : ' ') +
          'Several risky actions were approved within two seconds. Consider narrowing pre-approvals instead.';
      }
    } catch (e) {
      error =
        e instanceof ApiProblem && e.problem?.code === 'APPROVAL_EXPIRED'
          ? 'That request expired; nothing ran. Ask again if you still want it.'
          : e instanceof ApiProblem && e.problem?.code === 'APPROVAL_CONSUMED'
            ? 'That approval was already used; nothing ran again.'
            : 'The decision was not saved, or the action did not run.';
    }
    await load();
  }

  onMount(() => {
    void load();
    // The chat stream announces new approvals (`signal`); this slow poll is the fallback for
    // approvals raised elsewhere, since SSE is never the only source of truth (api conventions 7).
    let tick = 0;
    timer = setInterval(() => {
      now = Date.now();
      tick += 1;
      if (tick % 15 === 0) void load();
    }, 1000);
  });
  onDestroy(() => {
    clearInterval(timer);
  });
</script>

{#if pending.length > 0 || notice || error}
  <section class="approvals" aria-label="Pending approvals">
    {#if notice}<p class="notice" role="status">{notice}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    {#each pending as a (a.id)}
      {@const file = fileChange(a)}
      <article class="card" data-class={a.actionClass}>
        <header>
          <span class="class">{a.actionClass}</span>
          <code>{a.toolName}</code>
          <span class="muted">expires in {secondsLeft(a.expiresAt, now)} s</span>
        </header>
        <p class="muted">{a.reason}</p>
        {#if a.tainted}
          <p class="taint">
            This turn has read untrusted content (file names or contents). Check that this is
            what you asked for.
          </p>
        {/if}
        {#if file}
          <dl>
            <dt>{file.change === 'create' ? 'New file' : 'Replaces the text of'}</dt>
            <dd><code>{file.path}</code></dd>
            {#if file.removedLines > 0}
              <dt>Lines it removes or changes ({file.removedLines})</dt>
              <dd><pre class="text removed">{file.removed}</pre></dd>
            {/if}
            <dt>Complete new text</dt>
            <dd><pre class="text">{file.content === '' ? '(empty)' : file.content}</pre></dd>
          </dl>
        {:else}
        <dl>
          <dt>Arguments</dt>
          <dd><pre>{JSON.stringify(a.args, null, 2)}</pre></dd>
          <dt>Exact targets</dt>
          <dd>
            <ul>
              {#each scopeLines(a.resolvedScope) as line, i (i)}<li><code>{line}</code></li>{/each}
            </ul>
          </dd>
        </dl>
        {/if}
        {#if frictionOf(a.actionClass) === 'typed'}
          <label for={`confirm-${a.id}`}>
            Type <code>{confirmPhrase(a)}</code> to confirm
          </label>
          <input
            id={`confirm-${a.id}`}
            autocomplete="off"
            spellcheck="false"
            bind:value={typed[a.id]}
          />
        {/if}
        <div class="actions">
          <button class="reject" onclick={() => decide(a, 'reject')}>Reject</button>
          <button
            class="approve"
            disabled={!canConfirm(a, typed[a.id] ?? '')}
            onclick={() => decide(a, 'approve')}
          >
            Approve {a.actionClass.toLowerCase()}
          </button>
        </div>
      </article>
    {/each}
  </section>
{/if}

<style>
  .approvals {
    display: grid;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  .card {
    border: 1px solid var(--line);
    border-left: 4px solid var(--accent);
    border-radius: 6px;
    padding: 0.75rem;
    display: grid;
    gap: 0.5rem;
    background: var(--bg);
  }
  .card[data-class='Destructive'],
  .card[data-class='Financial'] {
    border-left-color: var(--blocked);
  }
  .card[data-class='External'],
  .card[data-class='Delegate'] {
    border-left-color: var(--warn);
  }
  header {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
    flex-wrap: wrap;
  }
  .class {
    font-weight: 600;
  }
  .muted {
    color: var(--text-2);
    margin: 0;
  }
  .taint,
  .notice {
    color: var(--warn);
    margin: 0;
  }
  .error {
    color: var(--blocked);
    margin: 0;
  }
  dl {
    margin: 0;
    display: grid;
    gap: 0.25rem;
  }
  dt {
    font-size: 0.8rem;
    color: var(--text-3);
  }
  dd {
    margin: 0;
  }
  pre,
  ul {
    margin: 0;
    font-family: var(--mono);
    font-size: 0.85rem;
    overflow-x: auto;
  }
  .text {
    max-height: 16rem;
    overflow: auto;
    padding: 0.5rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
  }
  .removed {
    border-color: var(--blocked);
  }
  ul {
    padding-left: 1.1rem;
    max-height: 12rem;
    overflow-y: auto;
  }
  input {
    width: 100%;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
  }
  button {
    padding: 0.45rem 0.9rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
  }
  .approve {
    background: var(--accent-fill);
    border-color: var(--accent-fill);
    color: #fff;
  }
  .card[data-class='Destructive'] .approve,
  .card[data-class='Financial'] .approve {
    background: var(--blocked);
    border-color: var(--blocked);
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
