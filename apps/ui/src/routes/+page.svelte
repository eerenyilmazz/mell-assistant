<script lang="ts">
  import type {
    ApprovalResponse,
    ConversationResponse,
    ModelResponse,
    Profile,
  } from '@mell/contracts';
  import { onDestroy, onMount } from 'svelte';
  import { PushToTalk, browserMicrophone } from '../lib/voice.svelte.js';
  import { desktopLaunchToken } from '../lib/desktop.js';
  import { ApiProblem, MellApi } from '../lib/api.js';
  import ApprovalPanel from '../lib/ApprovalPanel.svelte';
  import { ChatState } from '../lib/chat.svelte.js';
  import { pickProfile, storeProfileName, storedProfileName } from '../lib/profile.js';

  const api = new MellApi();
  const chat = new ChatState(api);

  let signedIn = $state(false);
  let launchToken = $state('');
  let loginError = $state('');

  let profiles = $state<Profile[]>([]);
  let profileName = $state(storedProfileName());
  const profile = $derived(pickProfile(profiles, profileName));

  /** ADR 0019: switching profile is explicit, and the open chat closes with it. */
  function switchProfile(name: string): void {
    profileName = name;
    storeProfileName(name);
    activeId = undefined;
    chat.clear();
    void checkReview();
  }
  let models = $state<ModelResponse[]>([]);
  let conversations = $state<ConversationResponse[]>([]);
  const shown = $derived(conversations.filter((c) => c.profileId === profile?.id));
  let selectedModelId = $state('');
  let activeId = $state<string | undefined>();

  /** The approved call runs as the next turn of the open conversation (PLAN 9.4, J4). */
  async function continueAfterApproval(a: ApprovalResponse): Promise<boolean> {
    if (activeId === undefined || chat.busy) return false;
    void chat.send(activeId, `Approved: ${a.toolName}`, a.id);
    return true;
  }
  let draft = $state('');
  let newModelName = $state('');
  let notice = $state('');
  const TOOL_STATUS = {
    running: 'running',
    ok: 'done',
    refused: 'refused by the device',
    blocked: 'blocked by policy',
    error: 'failed',
    waiting: 'waiting for your approval',
  } as const;
  let thread: HTMLElement | undefined = $state();

  const enabledModels = $derived(models.filter((m) => m.enabled));
  const active = $derived(conversations.find((c) => c.id === activeId));
  const activeModel = $derived(models.find((m) => m.id === active?.modelId));

  const tierLabel = (m: ModelResponse): string => `${m.name} · ${m.dataTier}`;

  async function signedInNow(): Promise<void> {
    signedIn = true;
    await refresh();
    await checkTools();
    await checkReview();
    voice.enable(await api.voiceStatus().then((s) => s.available).catch(() => false));
  }

  async function login(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    loginError = '';
    try {
      await api.login(launchToken.trim());
      launchToken = '';
      await signedInNow();
    } catch (error) {
      loginError =
        error instanceof ApiProblem && error.status === 401
          ? 'That launch token is invalid, expired or already used. Restart the backend for a new one.'
          : 'Could not reach the backend.';
    }
  }

  async function refresh(): Promise<void> {
    [profiles, models, conversations] = await Promise.all([
      api.profiles(),
      api.models(),
      api.conversations(),
    ]);
    selectedModelId = enabledModels[0]?.id ?? '';
  }

  async function addModel(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    notice = '';
    const provider = (await api.providers()).find((p) => p.enabled);
    if (provider === undefined || newModelName.trim() === '') return;
    try {
      await api.createModel(provider.id, newModelName.trim());
      newModelName = '';
      await refresh();
    } catch {
      notice = 'Could not add the model.';
    }
  }

  async function open(id: string): Promise<void> {
    activeId = id;
    chat.load(await api.messages(id));
    scrollDown();
  }

  async function newChat(): Promise<void> {
    if (profile === undefined || selectedModelId === '') return;
    const created = await api.createConversation(profile.id, selectedModelId);
    conversations = [created, ...conversations];
    activeId = created.id;
    chat.clear();
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const text = draft.trim();
    if (text === '') return;
    draft = '';
    await ask(text);
  }

  // Voice loop v0 (PLAN 11.1): the transcript goes out as a normal message, through the same
  // permissions and on-screen approvals as typed text.
  // While Mell is still answering, the transcript waits in the message box instead of being lost.
  const voice = new PushToTalk(api, browserMicrophone(), (text) => {
    if (chat.busy) draft = text;
    else void ask(text, true);
  });
  let readAloud = $state(false);
  try {
    readAloud = localStorage.getItem('mell.readAloud') === '1';
  } catch {
    /* storage blocked: off */
  }
  function setReadAloud(on: boolean): void {
    readAloud = on;
    try {
      localStorage.setItem('mell.readAloud', on ? '1' : '0');
    } catch {
      /* not kept; still applies now */
    }
  }
  let player: HTMLAudioElement | undefined;
  async function speakLast(): Promise<void> {
    const last = chat.exchanges.at(-1);
    if (last?.status !== 'completed' || last.answer.trim() === '') return;
    try {
      const audio = await api.speak(last.answer.slice(0, 4000));
      player?.pause();
      player = new Audio(URL.createObjectURL(audio));
      await player.play();
    } catch {
      /* reading aloud is best effort; the answer is on screen */
    }
  }
  function voiceKey(event: KeyboardEvent): void {
    // Ctrl+Space starts and stops push-to-talk while Mell is in front.
    if (event.ctrlKey && event.code === 'Space' && voice.state !== 'off' && !chat.busy) {
      event.preventDefault();
      void voice.toggle();
    }
  }

  async function ask(text: string, spoken = false): Promise<void> {
    if (chat.busy) return;
    if (activeId === undefined) await newChat();
    if (activeId === undefined) return;
    const id = activeId;
    const done = chat.send(id, text);
    scrollDown();
    await done;
    conversations = await api.conversations();
    if (readAloud || spoken) await speakLast();
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      (event.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
    }
  }

  function scrollDown(): void {
    queueMicrotask(() => thread?.scrollTo({ top: thread.scrollHeight }));
  }

  $effect(() => {
    // Keep the newest tokens in view while a turn streams.
    if (chat.busy) void chat.exchanges.at(-1)?.answer, scrollDown();
  });

  let toolState = $state<'up' | 'restarting' | 'none' | undefined>();
  let toolTimer: ReturnType<typeof setInterval> | undefined;
  onDestroy(() => {
    clearInterval(toolTimer);
  });
  /** Facts Mell noticed that wait for a decision (P4-10). */
  let toReview = $state(0);
  async function checkReview(): Promise<void> {
    if (profile === undefined) return;
    toReview = await api
      .memoryEntries(profile.id, 'candidate')
      .then((c) => c.length)
      .catch(() => 0);
  }
  async function checkTools(): Promise<void> {
    toolState = await api
      .toolStatus()
      .then((s) => s.state)
      .catch(() => undefined);
  }

  onMount(async () => {
    document.title = 'Mell';
    toolTimer = setInterval(() => {
      if (!signedIn) return;
      void checkTools();
      void checkReview();
    }, 15_000);
    // The launch token works once; a reload must not lock the user out.
    if (await api.resume().catch(() => false)) {
      await signedInNow();
      return;
    }
    // In the desktop window the shell hands over the launch token once (ADR 0030).
    const token = await desktopLaunchToken();
    if (token !== null) {
      try {
        await api.login(token);
        await signedInNow();
      } catch {
        /* expired or used: the sign-in form stays */
      }
    }
  });
</script>

<svelte:window onkeydown={voiceKey} />

{#if !signedIn}
  <main class="login">
    <form onsubmit={login}>
      <h1>Mell</h1>
      <p class="muted">
        Paste the launch token printed in the terminal where the backend started. It is valid for
        five minutes and works once.
      </p>
      <label for="token">Launch token</label>
      <input id="token" bind:value={launchToken} autocomplete="off" spellcheck="false" required />
      {#if loginError}<p class="error" role="alert">{loginError}</p>{/if}
      <button class="primary" type="submit">Sign in</button>
    </form>
  </main>
{:else}
  <div class="shell">
    <aside>
      <div class="brand">Mell</div>
      <button class="primary wide" onclick={newChat} disabled={selectedModelId === ''}>
        New chat
      </button>
      <label class="profile">
        Profile
        <select value={profile?.name ?? ''} onchange={(e) => switchProfile(e.currentTarget.value)}>
          {#each profiles as p (p.id)}<option value={p.name}>{p.name}</option>{/each}
        </select>
      </label>
      {#if profile?.name === 'work'}
        <p class="tool-state ok">Work: its own memory and chats; cloud models only if allowed for work.</p>
      {/if}
      <a class="activity-link" href="/activity">Activity log</a>
      <a class="activity-link" href="/memory"
        >Memory Center{toReview > 0 ? ` (${toReview} to review)` : ''}</a
      >
      <a class="activity-link" href="/settings">Model providers</a>
      {#if toolState === 'restarting'}
        <p class="tool-state" role="status">A tool server is restarting; its tools wait.</p>
      {:else if toolState === 'up'}
        <p class="tool-state ok">Device tools ready</p>
      {/if}
      <nav aria-label="Conversations">
        {#each shown as c (c.id)}
          <button class={['item', { current: c.id === activeId }]} onclick={() => open(c.id)}>
            <span class="title">{c.title || 'Untitled chat'}</span>
            <small>{new Date(c.updatedAt).toLocaleString()}</small>
          </button>
        {:else}
          <p class="muted pad">No conversations yet.</p>
        {/each}
      </nav>
    </aside>

    <main class="main">
      <ApprovalPanel {api} onApproved={continueAfterApproval} signal={chat.approvalSignal} />
      <header>
        {#if activeModel}
          <span class="muted">Model</span>
          <strong>{activeModel.name}</strong>
          <span class="tier" data-tier={activeModel.dataTier}>{activeModel.dataTier}</span>
          <span class="muted">{activeModel.costTier}</span>
        {:else if enabledModels.length > 0}
          <label for="model" class="muted">Model for new chats</label>
          <select id="model" bind:value={selectedModelId}>
            {#each enabledModels as m (m.id)}
              <option value={m.id}>{tierLabel(m)} · {m.costTier}</option>
            {/each}
          </select>
        {/if}
      </header>

      {#if enabledModels.length === 0}
        <section class="onboarding">
          <h2>Add a model</h2>
          <p class="muted">
            Mell needs one model to answer. Enter the name of a model your local Ollama already has,
            for example <code>qwen3:8b</code>.
          </p>
          <form onsubmit={addModel}>
            <label for="model-name">Model name</label>
            <input id="model-name" bind:value={newModelName} placeholder="qwen3:8b" required />
            <button class="primary" type="submit">Add model</button>
          </form>
          {#if notice}<p class="error" role="alert">{notice}</p>{/if}
        </section>
      {:else}
        <section class="thread" bind:this={thread} aria-live="polite">
          {#each chat.exchanges as ex (ex.key)}
            <article>
              <div class="role">You</div>
              <p class="question">{ex.question}</p>
              <div class="role">Mell</div>
              {#if ex.tools?.length}
                <ul class="tools">
                  {#each ex.tools as t (t.callId)}
                    <li class={t.status}>⚙ {t.tool} · {TOOL_STATUS[t.status]}</li>
                  {/each}
                </ul>
              {/if}
              <div class="answer">
                {#each ex.blocks as block, i (i)}
                  <!-- Sanitised by DOMPurify in toBlocks (PLAN 16.0 rule 4). -->
                  {@html block.html}
                {/each}
                {#if ex.status === 'streaming' && ex.blocks.length === 0}
                  <span class="muted">Thinking…</span>
                {/if}
              </div>
              {#if ex.status === 'cancelled'}<p class="state warn">Stopped.</p>{/if}
              {#if ex.status === 'failed'}
                <p class="state blocked" role="alert">{ex.error ?? 'The turn failed.'}</p>
                {#if ex === chat.exchanges.at(-1) && !chat.busy}
                  <button class="retry" onclick={() => ask(ex.question)}>Retry</button>
                {/if}
              {/if}
              {#if ex.saved}
                <p class="memory">
                  {#if ex.saved.undone}
                    Removed from memory: “{ex.saved.content}”
                  {:else}
                    {ex.saved.confirmed ? 'Saved to memory' : 'Proposed for memory (needs review)'}:
                    “{ex.saved.content}”
                    <button class="inline" onclick={() => chat.undoSaved(ex)}>Undo</button>
                  {/if}
                </p>
              {/if}
              {#if ex.memoryRefused}
                <p class="state warn">Not saved to memory: {ex.memoryRefused}</p>
              {/if}
              {#if ex.memoryError}<p class="state blocked" role="alert">{ex.memoryError}</p>{/if}
              {#if ex.forget}
                <div class="memory">
                  {#if ex.forget.length === 0}
                    <p>No memory entry matches. Open the Memory Center to find it.</p>
                  {:else}
                    <p>
                      Delete these memory entries? Each one, with its history, is removed now and
                      from backups within about three months.
                    </p>
                    <ul>
                      {#each ex.forget as entry (entry.id)}
                        <li>
                          “{entry.content}”
                          {#if entry.deleted}
                            <span class="muted">· deleted</span>
                          {:else}
                            <button class="inline" onclick={() => chat.forgetEntry(ex, entry.id)}
                              >Delete</button
                            >
                          {/if}
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </div>
              {/if}
              {#if ex.status === 'completed' && ex.usage}
                <p class="receipt">
                  {ex.model ?? ''} · {ex.usage.inputTokens + ex.usage.outputTokens} tokens
                  {#if ex.ttftMs !== undefined}· first token {ex.ttftMs} ms{/if}
                  {#if ex.memoryIds?.length}· {ex.memoryIds.length} from memory{/if}
                  {#if ex.tainted}· read untrusted content{/if}
                </p>
              {/if}
            </article>
          {:else}
            <p class="muted pad">Ask something to start.</p>
          {/each}
        </section>

        <form class="composer" onsubmit={submit}>
          <textarea
            bind:value={draft}
            onkeydown={onKey}
            rows="2"
            placeholder="Write a message. Enter sends, Shift+Enter adds a line."
            aria-label="Message"
          ></textarea>
          <div class="actions">
            {#if chat.busy}
              <button type="button" class="danger" onclick={() => chat.stop()}>Stop</button>
            {:else}
              <button class="primary" type="submit" disabled={draft.trim() === ''}>Send</button>
            {/if}
            {#if voice.state !== 'off'}
              <button
                type="button"
                class={voice.state === 'listening' ? 'mic listening' : 'mic'}
                aria-pressed={voice.state === 'listening'}
                disabled={voice.state === 'transcribing' || chat.busy}
                onclick={() => voice.toggle()}
              >
                {voice.state === 'listening'
                  ? 'Stop and send'
                  : voice.state === 'transcribing'
                    ? 'Understanding…'
                    : 'Speak'}
              </button>
            {/if}
          </div>
        </form>
        {#if voice.state !== 'off'}
          <div class="voice-bar" role="status">
            {#if voice.state === 'listening'}
              <span class="mic-on">● Microphone on</span>
              <meter min="0" max="1" low="0.05" high="0.9" optimum="0.4" value={voice.level}></meter>
            {:else}
              <span class="muted">Microphone off · Ctrl+Space to speak</span>
            {/if}
            <label class="muted">
              <input
                type="checkbox"
                checked={readAloud}
                onchange={(e) => setReadAloud(e.currentTarget.checked)}
              />
              Read replies aloud
            </label>
            {#if voice.error}<span class="state blocked">{voice.error}</span>{/if}
          </div>
        {/if}
      {/if}
    </main>
  </div>
{/if}

<style>
  .login {
    display: grid;
    place-items: center;
    min-height: 100%;
  }
  .login form {
    width: min(26rem, 92vw);
    display: grid;
    gap: 0.6rem;
  }
  h1,
  h2 {
    margin: 0;
    font-weight: 600;
  }
  .muted {
    color: var(--text-2);
  }
  .pad {
    padding: 0.75rem 1rem;
  }
  .error {
    color: var(--blocked);
    margin: 0;
  }
  input,
  select,
  textarea {
    width: 100%;
    padding: 0.5rem 0.65rem;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  button {
    padding: 0.5rem 0.9rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--surface);
  }
  button.primary {
    background: var(--accent-fill);
    border-color: var(--accent-fill);
    color: #fff;
  }
  button.danger {
    border-color: var(--blocked);
    color: var(--blocked);
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  button.wide {
    width: 100%;
  }

  .shell {
    display: grid;
    grid-template-columns: 16rem 1fr;
    height: 100%;
  }
  aside {
    background: var(--surface);
    border-right: 1px solid var(--line);
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    overflow: hidden;
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .mic.listening {
    background: var(--blocked);
    border-color: var(--blocked);
    color: #fff;
  }
  .voice-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.8rem;
    align-items: center;
    font-size: 0.85rem;
    padding: 0 0 0.4rem;
  }
  .mic-on {
    color: var(--blocked);
    font-weight: 600;
  }
  .profile {
    display: grid;
    gap: 0.2rem;
    margin: 0.5rem 0;
    font-size: 0.8rem;
    color: var(--text-2);
  }
  .profile select {
    padding: 0.3rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
  }
  .tool-state {
    margin: 0.3rem 0 0;
    font-size: 0.8rem;
    color: var(--warn);
  }
  .tool-state.ok {
    color: var(--text-2);
  }
  .activity-link {
    color: var(--accent);
    font-size: 0.9rem;
  }
  .brand {
    font-weight: 600;
    letter-spacing: 0.02em;
  }
  nav {
    overflow-y: auto;
    display: grid;
    gap: 0.15rem;
  }
  .item {
    text-align: left;
    background: none;
    border: 1px solid transparent;
    display: grid;
  }
  .item .title {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .item small {
    color: var(--text-3);
    font-family: var(--mono);
    font-size: 0.72rem;
  }
  .item.current {
    background: var(--accent-tint);
    border-color: var(--accent);
  }

  .main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
  }
  header {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    padding: 0.6rem 1rem;
    border-bottom: 1px solid var(--line);
    min-height: 3rem;
  }
  header select {
    width: auto;
  }
  .tier {
    font-family: var(--mono);
    font-size: 0.75rem;
    padding: 0.05rem 0.45rem;
    border: 1px solid var(--line-strong);
    border-radius: 999px;
  }
  .tier[data-tier='local'] {
    color: var(--ok);
    border-color: var(--ok);
  }
  .tier[data-tier='may-train'],
  .tier[data-tier='unknown'] {
    color: var(--warn);
    border-color: var(--warn);
  }

  .thread {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.5rem;
    max-width: 52rem;
    width: 100%;
    margin: 0 auto;
  }
  article {
    padding: 1rem 0;
    border-bottom: 1px solid var(--line);
  }
  .role {
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-2);
    margin-top: 0.5rem;
  }
  .question {
    font-weight: 500;
    margin: 0.15rem 0 0.5rem;
    white-space: pre-wrap;
  }
  .answer :global(p) {
    margin: 0.3rem 0;
  }
  .answer :global(pre) {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 0.7rem;
    overflow-x: auto;
  }
  .answer :global(a) {
    color: var(--accent);
  }
  .retry {
    margin-top: 0.4rem;
    padding: 0.25rem 0.7rem;
  }
  .tools {
    margin: 0.2rem 0 0.4rem;
    padding: 0;
    list-style: none;
    font-family: var(--mono);
    font-size: 0.78rem;
    color: var(--text-2);
  }
  .tools .blocked,
  .tools .refused,
  .tools .error {
    color: var(--blocked);
  }
  .tools .waiting {
    color: var(--warn);
  }
  .memory {
    margin: 0.5rem 0 0;
    padding: 0.4rem 0.6rem;
    border-left: 3px solid var(--accent);
    font-size: 0.9rem;
  }
  .memory p,
  .memory ul {
    margin: 0.2rem 0;
  }
  .inline {
    margin-left: 0.4rem;
    padding: 0.1rem 0.5rem;
  }
  .receipt,
  .state {
    margin: 0.4rem 0 0;
    font-family: var(--mono);
    font-size: 0.78rem;
    color: var(--text-2);
  }
  /* Messages the person must read are body text, not a receipt. */
  .state.warn,
  .state.blocked {
    font-family: var(--sans);
    font-size: 0.9rem;
  }
  .state.warn {
    color: var(--warn);
  }
  .state.blocked {
    color: var(--blocked);
  }
  .composer {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.6rem;
    padding: 0.75rem 1.5rem 1rem;
    border-top: 1px solid var(--line);
    max-width: 52rem;
    width: 100%;
    margin: 0 auto;
    align-items: end;
  }
  textarea {
    resize: none;
  }
  .onboarding {
    max-width: 30rem;
    margin: 3rem auto;
    padding: 0 1rem;
    display: grid;
    gap: 0.6rem;
  }
  .onboarding form {
    display: grid;
    gap: 0.5rem;
  }

  @media (max-width: 720px) {
    .shell {
      grid-template-columns: 1fr;
      grid-template-rows: auto 1fr;
    }
    aside {
      max-height: 11rem;
    }
  }
</style>
