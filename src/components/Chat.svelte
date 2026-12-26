<script lang="ts">
  import { untrack } from 'svelte';
  import { CHAT_LENGTH, canRead, sidesOf, type Note } from '../lib/chat.ts';
  import { devicesOf } from '../lib/engine.ts';
  import { session } from '../lib/session.svelte.ts';
  import { play } from '../lib/sound.ts';

  let text = $state('');
  let list = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let bubble = $state.raw<Note | null>(null);
  let picked = $state<'team' | 'all' | null>(null);

  const notes = $derived(session.chat.filter((x) => canRead(x, session.players, session.device)));
  const last = $derived(notes.at(-1));
  /** Tím, ktorému sa dá písať zvlášť. Kto hrá za tím z jediného zariadenia, nemá komu. */
  const team = $derived.by(() => {
    const sides = sidesOf(session.players, session.device);
    return sides.length === 1 && devicesOf(session.players, sides[0]).length > 1 ? sides[0] : null;
  });
  // Počas duelu sa píše najprv svojim, nech súper nevidí, na čom sa tím dohaduje.
  const playing = $derived(!!session.view && session.view.phase !== 'done');
  const toTeam = $derived(team !== null && (picked ?? (playing ? 'team' : 'all')) === 'team');

  // Nová správa sa na chvíľu ukáže hore, aj keď je chat zavretý.
  let shown = untrack(() => last?.n ?? 0);
  $effect(() => {
    const note = last;
    if (!note) return;
    return untrack(() => {
      const fresh = note.n > shown && note.n > session.chatRead && note.device !== session.device;
      shown = note.n;
      if (session.chatOpen) session.chatRead = note.n;
      if (!fresh) return;
      if (note.kind === 'say') play('chat');
      if (session.chatOpen) return;
      bubble = note;
      const timer = setTimeout(() => (bubble = null), 4500);
      return () => clearTimeout(timer);
    });
  });

  $effect(() => {
    if (!session.chatOpen) return;
    bubble = null;
    untrack(() => (session.chatRead = last?.n ?? 0));
    // Na mobile by klávesnica hneď zakryla hru, tam ju otvorí až ťuknutie.
    if (matchMedia('(hover: hover)').matches) input?.focus();
  });
  $effect(() => {
    if (last && list) list.scrollTop = list.scrollHeight;
  });

  function send(e: SubmitEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    session.say(text, toTeam ? team : null);
    text = '';
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') session.chatOpen = false; }} />

{#if session.chatOpen}
  <div class="chat" role="dialog" aria-label="Chat">
    <header>
      <h2>Chat</h2>
      <button class="quiet" onclick={() => (session.chatOpen = false)}>Zavrieť</button>
    </header>
    <div class="list" bind:this={list} role="log" aria-live="polite">
      {#each notes as x (x.n)}
        {#if x.kind === 'info'}
          <p class="info">{x.text}</p>
        {:else}
          <div class={['say', x.side === null ? '' : `s${x.side}`, { mine: x.device === session.device }]}>
            <small><b>{x.device === session.device ? 'Ty' : x.name}</b>{x.to === null ? '' : ' len tímu'}</small>
            <p>{x.text}</p>
          </div>
        {/if}
      {:else}
        <p class="info">Napíš prvú správu.</p>
      {/each}
    </div>
    {#if team !== null}
      <div class="to" role="radiogroup" aria-label="Komu">
        <label><input type="radio" name="to" checked={toTeam} onchange={() => (picked = 'team')} /><span>Môj tím</span></label>
        <label><input type="radio" name="to" checked={!toTeam} onchange={() => (picked = 'all')} /><span>Všetci</span></label>
      </div>
    {/if}
    <form onsubmit={send}>
      <input bind:this={input} bind:value={text} maxlength={CHAT_LENGTH} autocomplete="off" enterkeyhint="send" aria-label="Správa" placeholder={toTeam ? 'Správa pre tím' : 'Správa pre všetkých'} />
      <button type="submit">Poslať</button>
    </form>
  </div>
{:else if bubble}
  {#key bubble.n}
    <button class={['bubble', bubble.side === null ? '' : `s${bubble.side}`]} onclick={() => (session.chatOpen = true)}>
      {#if bubble.kind === 'say'}<b>{bubble.name}</b>{/if} <span>{bubble.text}</span>
    </button>
  {/key}
{/if}

<style>
  .chat {
    position: fixed; z-index: 25; top: 1rem; right: 1rem; bottom: 1rem; width: 22rem;
    display: grid; grid-template: auto minmax(0, 1fr) auto auto / minmax(0, 1fr);
    background: var(--panel); border: 2px solid var(--line); border-radius: 14px; animation: slide 0.25s ease-out;
  }
  @keyframes slide { from { transform: translateX(1.5rem); opacity: 0; } }
  header { display: flex; justify-content: space-between; align-items: center; padding: 0.3rem 0.6rem 0.3rem 1rem; }
  h2 { font: 850 1.9rem/1 var(--display); }
  .list { overflow-y: auto; overscroll-behavior: contain; padding: 0.4rem 1rem 0.8rem; display: flex; flex-direction: column; gap: 0.55rem; }
  .list > :first-child { margin-top: auto; }
  .say { --c: var(--cream); max-width: 85%; align-self: start; padding: 0.35rem 0.75rem 0.5rem; border-radius: 10px; background: var(--studio); overflow-wrap: anywhere; }
  .s0 { --c: var(--p0); }
  .s1 { --c: #6ea3ff; }
  .mine { align-self: end; background: var(--line); }
  .say p { line-height: 1.3; }
  small { display: block; font-size: 0.9rem; color: var(--muted); }
  small b, .bubble b { color: var(--c); font-weight: 800; }
  .info { text-align: center; color: var(--muted); font-size: 0.95rem; }

  .to { display: flex; gap: 3px; margin: 0 1rem 0.5rem; padding: 3px; background: var(--studio); border-radius: 10px; }
  .to label { position: relative; flex: 1; cursor: pointer; }
  .to input { position: absolute; opacity: 0; }
  .to span { display: block; padding: 0.35em; border-radius: 8px; text-align: center; font-weight: 700; }
  .to input:checked + span { background: var(--cream); color: var(--studio); }
  .to input:focus-visible + span { outline: 3px solid var(--cream); outline-offset: 2px; }
  form { display: grid; grid-template-columns: minmax(0, 1fr) auto; margin: 0 1rem 1rem; background: var(--studio); border: 2px solid var(--line); border-radius: 10px; }
  form:focus-within { border-color: var(--cream); }
  form input { min-width: 0; min-height: 2.9rem; padding: 0 0.9rem; background: none; border: 0; outline: 0; }
  form input::placeholder { color: var(--muted); }
  form button { padding: 0 1rem; border: 0; border-radius: 8px; background: none; font-weight: 750; }

  .bubble {
    --c: var(--cream); position: fixed; z-index: 24; top: max(0.5rem, env(safe-area-inset-top)); left: 50%; width: max-content; max-width: min(34rem, 94vw);
    padding: 0.6em 1em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left;
    background: var(--panel); border: 2px solid var(--cream); border-radius: 12px; translate: -50% 0; animation: drop 0.35s cubic-bezier(0.3, 1.5, 0.5, 1);
  }
  @keyframes drop { from { transform: translateY(-4rem); } }

  /* Na mobile je chat hore, aby ho nezakryla klávesnica. */
  @media (max-width: 720px) {
    .chat { inset: 0 0 auto; width: auto; height: min(56svh, 28rem); padding-top: env(safe-area-inset-top); border-width: 0 0 2px; border-radius: 0 0 14px 14px; }
    @keyframes slide { from { transform: translateY(-2rem); opacity: 0; } }
    form { margin-bottom: 0.8rem; }
  }
  @media (max-height: 520px) {
    .chat { top: 0; right: 0; bottom: 0; height: auto; border-width: 0 0 0 2px; border-radius: 0; }
    h2 { font-size: 1.4rem; }
    header { padding-block: 0; }
    .to { margin-bottom: 0.35rem; }
    .to span { padding: 0.15em; }
    form { margin-bottom: 0.5rem; }
    form input { min-height: 2.4rem; }
  }
</style>
