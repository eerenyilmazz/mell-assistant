<script lang="ts">
  import type { MemoryEntryResponse, MemoryScopeResponse, MemoryType } from '@mell/contracts';
  import { onMount } from 'svelte';
  import { ApiProblem, MellApi } from '../../lib/api.js';
  import { pickProfile, storedProfileName } from '../../lib/profile.js';
  import {
    countsByScope,
    deleteWarning,
    download,
    inScope,
    MEMORY_TYPES,
    scopeName,
    type ScopeFilter,
    type Tab,
  } from '../../lib/memory-center.js';

  const api = new MellApi();
  const TABS: { id: Tab; label: string }[] = [
    { id: 'current', label: 'Confirmed' },
    { id: 'candidate', label: 'Candidates' },
    { id: 'superseded', label: 'Superseded' },
  ];

  let profileId = $state('');
  let status = $state<'loading' | 'ready' | 'signed-out' | 'error'>('loading');
  let tab = $state<Tab>('current');
  let scope = $state<ScopeFilter>(undefined);
  let scopes = $state<MemoryScopeResponse[]>([]);
  let current = $state<MemoryEntryResponse[]>([]);
  let candidates = $state(0);
  let shown = $state<MemoryEntryResponse[]>([]);
  let query = $state('');
  let editing = $state<string | null>(null);
  let editText = $state('');
  let confirmingDelete = $state<string | null>(null);
  let message = $state('');
  let newContent = $state('');
  let newType = $state<MemoryType>('semantic');
  let newScope = $state<string>('');
  let newScopeName = $state('');

  const counts = $derived(countsByScope(current));
  const visible = $derived(inScope(shown, scope));

  const explain = (e: unknown): string =>
    e instanceof ApiProblem && e.problem?.detail !== undefined
      ? e.problem.detail
      : 'That did not work.';

  async function load(): Promise<void> {
    try {
      const [allScopes, confirmed, waiting] = await Promise.all([
        api.memoryScopes(profileId),
        api.memoryEntries(profileId, 'current'),
        api.memoryEntries(profileId, 'candidate'),
      ]);
      scopes = allScopes;
      current = confirmed;
      candidates = waiting.length;
      shown =
        query.trim() !== '' && tab === 'current'
          ? await api.searchMemory(profileId, query.trim())
          : tab === 'current'
            ? current
            : await api.memoryEntries(profileId, tab);
      status = 'ready';
    } catch {
      status = 'error';
    }
  }

  async function act(run: () => Promise<unknown>, done: string): Promise<void> {
    try {
      await run();
      message = done;
    } catch (e) {
      message = explain(e);
    }
    editing = null;
    confirmingDelete = null;
    await load();
  }

  async function add(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    await act(
      () =>
        api.createMemory({
          profileId,
          scopeId: newScope === '' ? null : newScope,
          memoryType: newType,
          content: newContent,
          sensitivity: 'normal',
        }),
      'Saved to memory.',
    );
    newContent = '';
  }

  async function addScope(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    await act(() => api.createMemoryScope(profileId, newScopeName), 'Scope added.');
    newScopeName = '';
  }

  async function exportAs(format: 'json' | 'markdown'): Promise<void> {
    try {
      const file = await api.exportMemory(profileId, format);
      download(file.filename, file.mediaType, file.content);
    } catch (e) {
      message = explain(e);
    }
  }

  onMount(async () => {
    document.title = 'Memory Center · Mell';
    if (!(await api.resume().catch(() => false))) {
      status = 'signed-out';
      return;
    }
    // The Memory Center shows the active profile's memory only (ADR 0019).
    profileId = pickProfile(await api.profiles(), storedProfileName())?.id ?? '';
    await load();
  });
</script>

<main class="memory">
  <header>
    <a href="/">← Back to chat</a>
    <h1>Memory Center</h1>
    <form
      role="search"
      onsubmit={(e) => {
        e.preventDefault();
        tab = 'current';
        void load();
      }}
    >
      <label for="q" class="sr">Search memory</label>
      <input id="q" placeholder="Search…" bind:value={query} />
    </form>
    <button onclick={() => exportAs('json')}>Export JSON</button>
    <button onclick={() => exportAs('markdown')}>Export Markdown</button>
  </header>

  {#if status === 'signed-out'}
    <p>Sign in on the <a href="/">chat page</a> first.</p>
  {:else if status === 'error'}
    <p class="blocked" role="alert">Could not load memory.</p>
  {:else if status === 'ready'}
    {#if message}<p class="notice" role="status">{message}</p>{/if}
    <div class="layout">
      <nav aria-label="Scopes">
        <button class={['scope', { on: scope === undefined }]} onclick={() => (scope = undefined)}>
          All <span>{current.length}</span>
        </button>
        <button class={['scope', { on: scope === null }]} onclick={() => (scope = null)}>
          global <span>{counts.get(null) ?? 0}</span>
        </button>
        {#each scopes as s (s.id)}
          <button class={['scope', { on: scope === s.id }]} onclick={() => (scope = s.id)}>
            {s.name} <span>{counts.get(s.id) ?? 0}</span>
          </button>
        {/each}
        <form onsubmit={addScope} class="new-scope">
          <label for="scope-name" class="sr">New scope</label>
          <input id="scope-name" placeholder="New scope" bind:value={newScopeName} required />
          <button type="submit">Add scope</button>
        </form>
        <p class="muted">{current.length} confirmed entries</p>
      </nav>

      <section>
        <div class="tabs" role="tablist">
          {#each TABS as t (t.id)}
            <button
              role="tab"
              aria-selected={tab === t.id}
              class={{ on: tab === t.id }}
              onclick={() => {
                tab = t.id;
                query = '';
                void load();
              }}>{t.label}{t.id === 'candidate' && candidates > 0 ? ` (${candidates})` : ''}</button
            >
          {/each}
        </div>

        {#if tab === 'current'}
          <form class="add" onsubmit={add}>
            <label for="new-content" class="sr">New memory</label>
            <input
              id="new-content"
              placeholder="Something Mell should remember"
              bind:value={newContent}
              required
              maxlength="2000"
            />
            <select bind:value={newType} aria-label="Type">
              {#each MEMORY_TYPES as type (type)}<option value={type}>{type}</option>{/each}
            </select>
            <select bind:value={newScope} aria-label="Scope">
              <option value="">global</option>
              {#each scopes as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
            </select>
            <button type="submit" class="primary">Add</button>
          </form>
        {/if}

        <ul class="entries">
          {#each visible as e (e.id)}
            <li class={{ candidate: !e.confirmed }}>
              {#if editing === e.id}
                <form
                  onsubmit={(ev) => {
                    ev.preventDefault();
                    void act(() => api.supersedeMemory(e.id, editText), 'Updated; the old version is kept as superseded.');
                  }}
                >
                  <label for={`edit-${e.id}`} class="sr">Corrected text</label>
                  <input id={`edit-${e.id}`} bind:value={editText} required maxlength="2000" />
                  <button type="submit" class="primary">Save</button>
                  <button type="button" onclick={() => (editing = null)}>Cancel</button>
                </form>
              {:else}
                <p class="content">{#if !e.confirmed}<strong>Candidate:</strong>{' '}{/if}{e.content}</p>
              {/if}
              <p class="meta">
                {e.memoryType} · {scopeName(scopes, e.scopeId)} · {new Date(e.createdAt).toLocaleString()}
                {#if e.originTainted}· <span class="warn">origin: untrusted content</span>{/if}
                {#if e.sensitivity === 'sensitive'}· sensitive{/if}
              </p>
              {#if confirmingDelete === e.id}
                <div class="confirm" role="alertdialog" aria-label="Confirm delete">
                  <p>{deleteWarning(e)}</p>
                  <button class="danger" onclick={() => act(() => api.deleteMemory(e.id), 'Deleted with its history.')}>
                    Delete
                  </button>
                  <button onclick={() => (confirmingDelete = null)}>Keep</button>
                </div>
              {:else if tab !== 'superseded'}
                <div class="actions">
                  {#if !e.confirmed}
                    <button class="primary" onclick={() => act(() => api.confirmMemory(e.id), 'Confirmed.')}>
                      Confirm
                    </button>
                  {:else}
                    <button
                      onclick={() => {
                        editing = e.id;
                        editText = e.content;
                      }}>Edit</button
                    >
                  {/if}
                  <button class="danger" onclick={() => (confirmingDelete = e.id)}>
                    {e.confirmed ? 'Delete' : 'Reject'}
                  </button>
                </div>
              {/if}
            </li>
          {:else}
            <li class="muted">Nothing here.</li>
          {/each}
        </ul>
      </section>
    </div>
  {/if}
</main>

<style>
  .memory {
    max-width: 72rem;
    margin: 0 auto;
    padding: 1rem;
    display: grid;
    gap: 0.75rem;
  }
  header {
    display: flex;
    gap: 0.5rem;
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
  .layout {
    display: grid;
    grid-template-columns: 14rem 1fr;
    gap: 1rem;
  }
  @media (max-width: 720px) {
    .layout {
      grid-template-columns: 1fr;
    }
  }
  nav {
    display: grid;
    /* The column stays as wide as the sidebar; a long input or scope name must not widen it. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.25rem;
    align-content: start;
  }
  .scope {
    display: flex;
    justify-content: space-between;
    text-align: left;
  }
  .scope.on,
  .tabs .on {
    border-color: var(--accent);
    background: var(--accent-tint);
  }
  .new-scope,
  .add,
  li form {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .new-scope input {
    flex: 1 1 8rem;
    min-width: 0;
  }
  .tabs {
    display: flex;
    gap: 0.25rem;
    margin-bottom: 0.75rem;
  }
  .add {
    margin-bottom: 0.75rem;
  }
  .add input,
  li form input {
    flex: 1 1 16rem;
  }
  input,
  select {
    padding: 0.4rem 0.55rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
  }
  button {
    padding: 0.4rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
  }
  .primary {
    background: var(--accent-fill);
    border-color: var(--accent-fill);
    color: #fff;
  }
  .danger {
    border-color: var(--blocked);
    color: var(--blocked);
  }
  .entries {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 0.5rem;
  }
  li {
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0.6rem 0.75rem;
    display: grid;
    gap: 0.35rem;
  }
  li.candidate {
    border-left: 4px solid var(--warn);
  }
  .content,
  .meta,
  .confirm p {
    margin: 0;
  }
  .meta,
  .muted {
    color: var(--text-2);
    font-size: 0.85rem;
    margin: 0;
  }
  .warn,
  .notice {
    color: var(--warn);
  }
  .blocked {
    color: var(--blocked);
  }
  .actions,
  .confirm {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    flex-wrap: wrap;
    align-items: center;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
</style>
