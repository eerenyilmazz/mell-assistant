<script lang="ts">
  import type { ActivityResponse } from '@mell/contracts';
  import { onMount } from 'svelte';
  import { MellApi } from '../../lib/api.js';
  import { describeActivity } from '../../lib/activity.js';

  const api = new MellApi();
  const FILTERS = ['', 'tool', 'approval', 'memory'] as const;
  let filter = $state<(typeof FILTERS)[number]>('');
  let rows = $state<ActivityResponse[]>([]);
  let status = $state<'loading' | 'ready' | 'signed-out' | 'error'>('loading');

  async function load(): Promise<void> {
    try {
      rows = await api.activity(filter === '' ? undefined : filter);
      status = 'ready';
    } catch {
      status = 'error';
    }
  }

  onMount(async () => {
    document.title = 'Activity · Mell';
    if (!(await api.resume().catch(() => false))) {
      status = 'signed-out';
      return;
    }
    await load();
  });
</script>

<main class="activity">
  <header>
    <a href="/">← Back to chat</a>
    <h1>Activity</h1>
    <label for="filter" class="muted">Type</label>
    <select id="filter" bind:value={filter} onchange={load}>
      {#each FILTERS as f (f)}<option value={f}>{f === '' ? 'All' : f}</option>{/each}
    </select>
  </header>
  <p class="muted">What Mell did and why. Rows hold ids, classes and hashes only, never content.</p>

  {#if status === 'signed-out'}
    <p>Sign in on the <a href="/">chat page</a> first.</p>
  {:else if status === 'error'}
    <p class="blocked" role="alert">Could not load the activity log.</p>
  {:else if status === 'ready'}
    <table>
      <thead><tr><th>Time</th><th>Type</th><th>Detail</th><th>Decision</th></tr></thead>
      <tbody>
        {#each rows.map((r) => ({ id: r.id, ...describeActivity(r) })) as row (row.id)}
          <tr>
            <td class="mono">{row.time}</td>
            <td class="mono">{row.type}</td>
            <td>{row.detail}</td>
            <td class={row.tone}>{row.decision}</td>
          </tr>
        {:else}
          <tr><td colspan="4" class="muted">Nothing recorded yet.</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}
</main>

<style>
  .activity {
    max-width: 64rem;
    margin: 0 auto;
    padding: 1rem;
    display: grid;
    gap: 0.75rem;
  }
  header {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    flex-wrap: wrap;
  }
  h1 {
    font-size: 1.2rem;
    margin: 0 auto 0 0;
  }
  a {
    color: var(--accent);
  }
  select {
    padding: 0.35rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
  }
  .muted {
    color: var(--text-2);
    margin: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9rem;
  }
  th,
  td {
    text-align: left;
    padding: 0.4rem 0.5rem;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
  th {
    color: var(--text-3);
    font-weight: 500;
  }
  .mono {
    font-family: var(--mono);
    white-space: nowrap;
  }
  .ok {
    color: var(--ok);
  }
  .warn {
    color: var(--warn);
  }
  .blocked {
    color: var(--blocked);
  }
</style>
