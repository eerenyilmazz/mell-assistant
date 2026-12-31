<script lang="ts">
  import type { PackResponse, ProviderResponse, SpendSummary } from '@mell/contracts';
  import { onMount } from 'svelte';
  import { MellApi } from '../../lib/api.js';
  import { pickProfile, storedProfileName } from '../../lib/profile.js';
  import { type UpdateInfo, approveUpdate, checkForUpdate, inDesktop } from '../../lib/desktop.js';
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
  let prices = $state<Record<string, { input: string; output: string }>>({});
  let caps = $state<Record<string, string>>({});
  let spend = $state<Record<string, SpendSummary>>({});
  let packs = $state<PackResponse[]>([]);
  // Packs belong to a profile (ADR 0019): this page shows the active one's.
  let packProfile = $state<{ id: string; name: string } | undefined>();
  let update = $state<UpdateInfo | null | undefined>();
  let updating = $state(false);

  async function check(): Promise<void> {
    try {
      update = await checkForUpdate();
      notice = update === null ? 'Mell is up to date.' : '';
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e);
    }
  }

  async function install(): Promise<void> {
    updating = true;
    notice = 'Waiting for running turns, then taking a backup snapshot…';
    try {
      await approveUpdate(() => api.updatePreflight());
    } catch (e) {
      updating = false;
      notice = `The update did not start: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  async function setPack(p: PackResponse, enabled: boolean, preApproved: boolean): Promise<void> {
    try {
      if (packProfile === undefined) return;
      await api.setPackState(packProfile.id, p.name, enabled, preApproved);
      packs = await api.packs(packProfile.id);
      notice = enabled
        ? `${p.name} is on${preApproved ? ' and pre-approved' : ''}.`
        : `${p.name} is off; its tools are gone from the next call.`;
    } catch {
      notice = 'The pack was not changed.';
    }
  }

  const usd = (n: number): string => `${n.toFixed(2)}`;
  const price = (s: string | undefined): number | undefined => {
    if (s === undefined || s.trim() === '') return undefined;
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  async function load(): Promise<void> {
    try {
      providers = await api.providers();
      spend = Object.fromEntries((await api.spend()).map((s) => [s.providerId, s]));
      packProfile = pickProfile(await api.profiles(), storedProfileName());
      packs = packProfile === undefined ? [] : await api.packs(packProfile.id);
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

  async function saveCap(p: ProviderResponse): Promise<void> {
    const raw = (caps[p.id] ?? '').trim();
    const cap = raw === '' ? null : price(raw);
    if (cap === undefined) {
      notice = 'Enter the cap as a number of US dollars, or leave it empty to remove it.';
      return;
    }
    try {
      await api.setProviderCap(p.id, cap);
      caps[p.id] = '';
      notice = cap === null ? 'Cap removed: this paid provider is blocked.' : `Monthly cap set to ${usd(cap)}.`;
      await load();
    } catch {
      notice = 'The cap was not saved.';
    }
  }

  async function addModel(p: ProviderResponse): Promise<void> {
    const name = (models[p.id] ?? '').trim();
    if (name === '') return;
    const input = price(prices[p.id]?.input);
    const output = price(prices[p.id]?.output);
    if (p.costTier === 'paid' && (input === undefined || output === undefined)) {
      notice = 'A paid model needs its input and output prices (USD per million tokens).';
      return;
    }
    try {
      await api.createModel(
        p.id,
        name,
        input === undefined || output === undefined
          ? undefined
          : { inputUsdPerMTok: input, outputUsdPerMTok: output },
      );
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
        <tr
          ><th>Provider</th><th>Endpoint</th><th>Tiers</th><th>This month</th><th>API key</th><th
            >Model</th
          ></tr
        >
      </thead>
      <tbody>
        {#each providers as p (p.id)}
          <tr>
            <td>{ADAPTER_DEFAULTS[p.adapter].label}</td>
            <td class="mono">{p.baseUrl}</td>
            <td class="mono">{p.costTier} · {p.dataTier}</td>
            <td>
              {#if p.costTier === 'paid'}
                <span class="mono"
                  >{usd(spend[p.id]?.monthUsd ?? 0)} / {p.monthlyCapUsd === null
                    ? 'no cap (blocked)'
                    : usd(p.monthlyCapUsd)}</span
                >
                <input
                  class="short"
                  inputmode="decimal"
                  aria-label="Monthly cap in US dollars"
                  placeholder="cap $"
                  bind:value={caps[p.id]}
                />
                <button onclick={() => saveCap(p)}>Set</button>
              {:else}
                <span class="muted">Free</span>
              {/if}
            </td>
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
              {#if p.costTier === 'paid'}
                <input
                  class="short"
                  inputmode="decimal"
                  aria-label="Input price, USD per million tokens"
                  placeholder="in $/M"
                  value={prices[p.id]?.input ?? ''}
                  oninput={(e) =>
                    (prices[p.id] = { input: e.currentTarget.value, output: prices[p.id]?.output ?? '' })}
                />
                <input
                  class="short"
                  inputmode="decimal"
                  aria-label="Output price, USD per million tokens"
                  placeholder="out $/M"
                  value={prices[p.id]?.output ?? ''}
                  oninput={(e) =>
                    (prices[p.id] = { input: prices[p.id]?.input ?? '', output: e.currentTarget.value })}
                />
              {/if}
              <button onclick={() => addModel(p)}>Add</button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>

    {#if inDesktop()}
      <h2>Updates</h2>
      <p class="muted">
        Updates are signed and checked before anything changes. Mell waits until no turn runs,
        takes a backup snapshot, installs, and goes back to this version if the new one does not
        start.
      </p>
      {#if update}
        <p><strong>Version {update.version}</strong> is available.</p>
        {#if update.notes}<pre class="notes">{update.notes}</pre>{/if}
        <button disabled={updating} onclick={install}>Back up and install {update.version}</button>
      {:else}
        <button onclick={check}>Check for updates</button>
      {/if}
    {/if}

    <h2>Capability packs{packProfile ? ` (${packProfile.name} profile)` : ''}</h2>
    <p class="muted">
      A pack adds tools. Pre-approval lets its Launch and Control calls run without asking each time;
      Write still asks in a turn that read untrusted content, and External, Destructive and Financial
      calls always ask.
    </p>
    <table>
      <thead><tr><th>Pack</th><th>Tools</th><th>On</th><th>Pre-approved</th></tr></thead>
      <tbody>
        {#each packs as p (p.name)}
          <tr>
            <td>{p.name}<br /><span class="muted">{p.description}</span></td>
            <td class="mono">{p.tools.map((t) => `${t.name} (${t.actionClass})`).join(', ')}</td>
            <td>
              <input
                type="checkbox"
                aria-label="Turn {p.name} on"
                checked={p.enabled}
                onchange={(e) => setPack(p, e.currentTarget.checked, false)}
              />
            </td>
            <td>
              <input
                type="checkbox"
                aria-label="Pre-approve {p.name}"
                checked={p.preApproved}
                disabled={!p.enabled}
                onchange={(e) => setPack(p, true, e.currentTarget.checked)}
              />
            </td>
          </tr>
        {:else}
          <tr><td colspan="4" class="muted">No packs yet; they arrive with Phase 3.</td></tr>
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
  .notes {
    white-space: pre-wrap;
    font-family: var(--mono);
    font-size: 0.8rem;
    margin: 0;
  }
  .short {
    width: 5.5rem;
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
