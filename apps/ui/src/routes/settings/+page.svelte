<script lang="ts">
  import type { ProviderResponse } from '@mell/contracts';
  import { onMount } from 'svelte';
  import { MellApi } from '../../lib/api.js';
  import {
    ADAPTER_DEFAULTS,
    type AdapterName,
    endpointProblem,
    newProvider,
  } from '../../lib/providers.js';

  const api = new MellApi();
  const ADAPTERS = Object.keys(ADAPTER_DEFAULTS) as AdapterName[];
  const TIERS = ['unknown', 'may-train', 'no-train'] as const;

  let providers = $state<ProviderResponse[]>([]);
  let status = $state<'loading' | 'ready' | 'signed-out' | 'error'>('loading');
  let notice = $state('');
  let adapter = $state<AdapterName>('anthropic');
  let baseUrl = $state(ADAPTER_DEFAULTS.anthropic.baseUrl);
  let dataTier = $state<(typeof TIERS)[number]>('unknown');
  let keys = $state<Record<string, string>>({});
  let models = $state<Record<string, string>>({});

  async function load(): Promise<void> {
    try {
      providers = await api.providers();
      status = 'ready';
    } catch {
      status = 'error';
    }
  }

  function pick(): void {
    baseUrl = ADAPTER_DEFAULTS[adapter].baseUrl;
  }

  async function add(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const problem = endpointProblem(baseUrl);
    if (problem !== undefined) {
      notice = problem;
      return;
    }
    try {
      await api.createProvider(newProvider(adapter, baseUrl, dataTier));
      notice = `${ADAPTER_DEFAULTS[adapter].label} added. Store its key and add a model below.`;
      await load();
    } catch {
      notice = 'Could not add the provider.';
    }
  }

  async function saveKey(p: ProviderResponse): Promise<void> {
    const key = keys[p.id] ?? '';
    try {
      await api.setProviderKey(p.id, key);
      keys[p.id] = '';
      notice = 'Key stored in the secret store.';
      await load();
    } catch {
      notice = 'The key was not stored. Is the secret store unlocked?';
    }
  }

  async function removeKey(p: ProviderResponse): Promise<void> {
    try {
      await api.deleteProviderKey(p.id);
      notice = 'Key removed.';
      await load();
    } catch {
      notice = 'The key was not removed.';
    }
  }

  async function addModel(p: ProviderResponse): Promise<void> {
    const name = (models[p.id] ?? '').trim();
    if (name === '') return;
    try {
      await api.createModel(p.id, name);
      models[p.id] = '';
      notice = `Model ${name} added; pick it in the chat.`;
    } catch {
      notice = 'Could not add the model.';
    }
  }

  onMount(async () => {
    document.title = 'Settings · Mell';
    if (!(await api.resume().catch(() => false))) {
      status = 'signed-out';
      return;
    }
    await load();
  });
</script>

<main class="settings">
  <header>
    <a href="/">← Back to chat</a>
    <h1>Model providers</h1>
  </header>
  <p class="muted">
    A provider's data tier decides what it may see. A new cloud provider starts at
    <strong>unknown</strong> and gets only your own messages, never memory or files. Raise it after
    you have read the provider's terms.
  </p>
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}

  {#if status === 'signed-out'}
    <p>Sign in on the <a href="/">chat page</a> first.</p>
  {:else if status === 'error'}
    <p class="blocked" role="alert">Could not load the providers.</p>
  {:else if status === 'ready'}
    <table>
      <thead>
        <tr><th>Provider</th><th>Endpoint</th><th>Tiers</th><th>API key</th><th>Model</th></tr>
      </thead>
      <tbody>
        {#each providers as p (p.id)}
          <tr>
            <td>{ADAPTER_DEFAULTS[p.adapter].label}</td>
            <td class="mono">{p.baseUrl}</td>
            <td class="mono">{p.costTier} · {p.dataTier}</td>
            <td>
              {#if p.hasKey}
                <span class="ok">Stored</span>
                <button onclick={() => removeKey(p)}>Remove</button>
              {:else if ADAPTER_DEFAULTS[p.adapter].needsKey || p.adapter === 'openai-compatible'}
                <input
                  type="password"
                  autocomplete="off"
                  aria-label="API key for {ADAPTER_DEFAULTS[p.adapter].label}"
                  placeholder="Paste the key"
                  bind:value={keys[p.id]}
                />
                <button disabled={(keys[p.id] ?? '').length < 8} onclick={() => saveKey(p)}>Save</button>
              {:else}
                <span class="muted">Not needed</span>
              {/if}
            </td>
            <td>
              <input aria-label="Model name" placeholder="model name" bind:value={models[p.id]} />
              <button onclick={() => addModel(p)}>Add</button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>

    <form class="add" onsubmit={add}>
      <h2>Add a provider</h2>
      <label>
        Provider
        <select bind:value={adapter} onchange={pick}>
          {#each ADAPTERS as a (a)}<option value={a}>{ADAPTER_DEFAULTS[a].label}</option>{/each}
        </select>
      </label>
      <label>Endpoint <input bind:value={baseUrl} placeholder="https://…" /></label>
      {#if adapter !== 'ollama'}
        <label>
          Data tier
          <select bind:value={dataTier}>
            {#each TIERS as t (t)}<option value={t}>{t}</option>{/each}
          </select>
        </label>
      {/if}
      <button type="submit">Add provider</button>
    </form>
  {/if}
</main>

<style>
  .settings {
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
  }
  h1 {
    font-size: 1.2rem;
    margin: 0 auto 0 0;
  }
  h2 {
    font-size: 1rem;
    margin: 0;
  }
  a {
    color: var(--accent);
  }
  .muted {
    color: var(--text-2);
    margin: 0;
  }
  .notice {
    margin: 0;
    padding: 0.4rem 0.6rem;
    border-left: 3px solid var(--accent);
  }
  .ok {
    color: var(--accent);
    margin-right: 0.4rem;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9rem;
  }
  th,
  td {
    text-align: left;
    padding: 0.4rem;
    border-bottom: 1px solid var(--line);
    vertical-align: middle;
  }
  .mono {
    font-family: var(--mono);
    font-size: 0.8rem;
  }
  input,
  select,
  button {
    padding: 0.3rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
  }
  .add {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    align-items: end;
  }
  .add h2 {
    width: 100%;
  }
  .add label {
    display: grid;
    gap: 0.2rem;
    font-size: 0.85rem;
  }
</style>
