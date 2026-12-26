<script lang="ts">
  import { untrack } from 'svelte';
  import Clock from './Clock.svelte';
  import { CHAT_LENGTH, channelsOf, inChannel, unread, type Channel, type Note } from '../lib/chat.ts';
  import { session } from '../lib/session.svelte.ts';
  import { play } from '../lib/sound.ts';
  import { TEAM } from '../lib/ui.ts';

  let text = $state('');
  let list = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let bubble = $state.raw<Note | null>(null);
  let picked = $state<Channel | undefined>();

  const channels = $derived(channelsOf(session.players, session.device));
  const own = $derived(channels.filter((c) => c !== null));
  /** Spoluhráči na iných zariadeniach. Bez nich by tímovú správu nemal kto čítať. */
  const mates = $derived(session.players.filter((p) => own.includes(p.side) && p.device !== session.device));
  // Počas duelu sa píše najprv svojim, nech súper nevidí, na čom sa tím dohaduje.
  const playing = $derived(!!session.view && session.view.phase !== 'done');
  const channel = $derived<Channel>(
    picked !== undefined && channels.includes(picked) ? picked : playing && own.length === 1 && mates.length ? own[0] : null,
  );
  const notes = $derived(session.chat.filter((x) => inChannel(x, channel)));
  const news = (c: Channel) => unread(session.chat, c, session.device, session.chatRead);
  const label = (c: Channel) => (c === null ? 'Všetci' : own.length > 1 ? TEAM[c] : 'Môj tím');
  const readers = $derived.by(() => {
    if (channel === null) return own.length ? 'Vidia to všetci v hre.' : 'Vidia to všetci v hre. Tímu môže písať len jeho hráč.';
    const names = mates.filter((p) => p.side === channel).map((p) => p.name);
    return names.length ? `Vidí to len tvoj tím: ${names.join(', ')}` : 'Na inom zariadení z tvojho tímu nikto nehrá.';
  });

  // Nová správa sa na chvíľu ukáže, aj keď je chat zavretý.
  const latest = $derived(session.chat.findLast((x) => channels.includes(x.to)));
  let shown = untrack(() => latest?.n ?? 0);
  $effect(() => {
    const note = latest;
    if (!note) return;
    return untrack(() => {
      const fresh = note.n > shown && note.n > session.chatStart && note.device !== session.device;
      shown = note.n;
      if (!fresh) return;
      if (note.kind === 'say') play('chat');
      if (session.chatOpen) return;
      bubble = note;
      const timer = setTimeout(() => (bubble = null), 4500);
      return () => clearTimeout(timer);
    });
  });

  // Čo je na obrazovke, je prečítané.
  $effect(() => {
    const n = notes.at(-1)?.n ?? 0;
    if (session.chatOpen && n) session.chatRead = { ...untrack(() => session.chatRead), [`${channel}`]: n };
  });
  $effect(() => {
    if (notes.length && list) list.scrollTop = list.scrollHeight;
  });
  $effect(() => {
    if (!session.chatOpen) return;
    bubble = null;
    // Vedľa otvoreného chatu sa hra zúži, viď app.css.
    document.documentElement.classList.add('chat-open');
    // Na mobile by klávesnica hneď zakryla hru, tam ju otvorí až ťuknutie.
    if (matchMedia('(hover: hover)').matches) input?.focus();
    return () => document.documentElement.classList.remove('chat-open');
  });

  // Klávesnica mobilu stránku nezmenší, len ju zakryje. Chat sa preto posunie nad ňu.
  let keyboard = $state(0);
  $effect(() => {
    const screen = window.visualViewport;
    if (!session.chatOpen || !screen) return;
    const fit = () => (keyboard = screen.scale > 1.05 ? 0 : Math.max(0, Math.round(innerHeight - screen.height - screen.offsetTop)));
    fit();
    screen.addEventListener('resize', fit);
    screen.addEventListener('scroll', fit);
    return () => {
      screen.removeEventListener('resize', fit);
      screen.removeEventListener('scroll', fit);
    };
  });

  function open(note: Note) {
    if (note.kind === 'say') picked = note.to;
    session.chatOpen = true;
  }

  function send(e: SubmitEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    session.say(text, channel);
    text = '';
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') session.chatOpen = false; }} />

{#if session.chatOpen}
  <div class={['chat', channel === null ? '' : `s${channel}`, { typing: keyboard > 120 }]} style="--keyboard: {keyboard}px" role="dialog" aria-label="Chat">
    <header>
      <div class="tabs" role="tablist" aria-label="Komu píšeš">
        {#if !own.length}<button role="tab" aria-selected="false" disabled>Môj tím</button>{/if}
        {#each [...own, null] as c (c)}
          <button role="tab" aria-selected={c === channel} class={c === null ? '' : `s${c}`} onclick={() => (picked = c)}>
            {label(c)}{#if c !== channel && news(c)}<span class="new" aria-label="Nové správy: {news(c)}">{news(c)}</span>{/if}
          </button>
        {/each}
      </div>
      {#if session.view?.running}<div class="time"><Clock view={session.view} mini /></div>{/if}
      <button class="close" aria-label="Zavrieť chat" onclick={() => (session.chatOpen = false)}>✕</button>
    </header>
    <p class="readers">{readers}</p>
    <div class="list" bind:this={list} role="log" aria-live="polite">
      {#each notes as x, i (x.n)}
        {#if x.kind === 'info'}
          <p class="info">{x.text}</p>
        {:else}
          {@render say(x, notes[i - 1]?.kind === 'say' && notes[i - 1].device === x.device)}
        {/if}
      {:else}
        <p class="info">Zatiaľ tu nie sú žiadne správy.</p>
      {/each}
    </div>
    <form onsubmit={send}>
      <input bind:this={input} bind:value={text} maxlength={CHAT_LENGTH} autocomplete="off" enterkeyhint="send" aria-label="Správa" placeholder={channel === null ? 'Napíš všetkým' : 'Napíš tímu'} />
      <button type="submit">Poslať</button>
    </form>
  </div>
{:else if bubble}
  {#key bubble.n}{@render notice(bubble)}{/key}
{/if}

{#snippet notice(x: Note)}
  <button class={['bubble', x.side === null ? '' : `s${x.side}`]} onclick={() => open(x)}>
    {#if x.kind === 'say'}<b>{x.name}{x.to === null ? '' : ' tímu'}:</b>{/if} {x.text}
  </button>
{/snippet}

{#snippet say(x: Note, follows: boolean)}
  <div class={['say', x.side === null ? '' : `s${x.side}`, { mine: x.device === session.device, follows }]}>
    {#if !follows && x.device !== session.device}<b>{x.name}</b>{/if}
    <p>{x.text}</p>
  </div>
{/snippet}

<style>
  .chat, .say, .bubble, .tabs button { --c: var(--cream); }
  .chat.s0, .say.s0, .bubble.s0, .tabs .s0 { --c: var(--p0); }
  .chat.s1, .say.s1, .bubble.s1, .tabs .s1 { --c: #6ea3ff; }

  .chat {
    position: fixed; z-index: 25; inset: 0 0 0 auto; width: var(--chat-width);
    display: grid; grid-template: auto auto minmax(0, 1fr) auto / minmax(0, 1fr);
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) 0;
    background: var(--panel); border-left: 2px solid var(--line); animation: side 0.25s ease-out;
  }
  @keyframes side { from { transform: translateX(3rem); opacity: 0; } }
  @keyframes rise { from { transform: translateY(3rem); opacity: 0; } }

  header { display: flex; align-items: center; gap: 0.4rem; padding: 0.75rem 0.5rem 0 1rem; }
  .tabs { flex: 1; min-width: 0; display: flex; gap: 3px; padding: 3px; background: var(--studio); border-radius: 10px; }
  .tabs button { flex: 1 1 0; display: flex; justify-content: center; align-items: center; gap: 0.4rem; min-height: 2.5rem; padding: 0 0.4rem; border: 0; border-radius: 8px; background: none; font-weight: 750; white-space: nowrap; }
  .tabs [aria-selected='true'] { background: var(--c); color: var(--studio); }
  .tabs button:disabled { opacity: 0.4; }
  .new { min-width: 1.3rem; padding: 0 0.3rem; border-radius: 1rem; background: #ffd23f; color: var(--studio); font: 800 0.85rem/1.3rem var(--text); }
  .close { flex: none; width: 2.75rem; height: 2.75rem; padding: 0; border: 0; border-radius: 10px; background: none; font-size: 1.1rem; }
  .close:hover { background: var(--line); }
  /* Čas je tu len na mobile, kde chat zakryje spodný panel. */
  .time { display: none; }

  .readers { padding: 0.5rem 1.2rem 0; color: var(--muted); font-size: 0.95rem; line-height: 1.3; }
  .list { overflow-y: auto; overscroll-behavior: contain; padding: 0.75rem 1rem; display: flex; flex-direction: column; gap: 0.7rem; }
  .list > :first-child { margin-top: auto; }
  .say { max-width: 85%; align-self: start; overflow-wrap: anywhere; }
  .say.follows { margin-top: -0.45rem; }
  .say b { display: block; padding: 0 0.2rem 0.1rem; font-size: 0.95rem; }
  .say b, .bubble b { color: var(--c); font-weight: 800; }
  .say p { width: fit-content; padding: 0.4rem 0.8rem 0.5rem; border-radius: 12px; background: var(--studio); line-height: 1.3; }
  .mine { align-self: end; }
  .mine p { background: var(--cream); color: var(--studio); font-weight: 600; }
  .info { text-align: center; color: var(--muted); font-size: 0.95rem; }

  form { display: grid; grid-template-columns: minmax(0, 1fr) auto; margin: 0 1rem 1rem; background: var(--studio); border: 2px solid var(--c); border-radius: 10px; }
  form input { min-width: 0; min-height: 2.9rem; padding: 0 0.9rem; background: none; border: 0; outline: 0; }
  form input::placeholder { color: var(--muted); }
  form button { padding: 0 1.1rem; border: 0; border-radius: 7px; background: var(--c); color: var(--studio); font-weight: 750; }

  .bubble {
    position: fixed; z-index: 24; right: clamp(1rem, 3vw, 3rem); bottom: 4.75rem; max-width: 22rem;
    padding: 0.6em 1em; text-align: left; overflow-wrap: anywhere;
    background: var(--panel); border: 2px solid var(--c); border-radius: 12px; animation: rise 0.35s cubic-bezier(0.3, 1.5, 0.5, 1);
  }

  /* Na mobile sa vysunie zdola, aby bolo vidno otázku. */
  @media (max-width: 720px) and (min-height: 521px) {
    .chat {
      inset: auto 0 var(--keyboard); width: auto; height: min(46svh, 25rem); padding: 0 0 env(safe-area-inset-bottom);
      border: 0; border-top: 2px solid var(--line); border-radius: 14px 14px 0 0; box-shadow: 0 -1rem 2rem rgb(23 17 31 / 0.6); animation-name: rise;
    }
    .typing { height: min(36svh, 16rem); padding-bottom: 0; }
    header { padding: 0.5rem 0.3rem 0 0.75rem; }
    .time { display: block; min-width: 2.2rem; text-align: center; }
    .readers { padding-top: 0.35rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .list { padding-block: 0.4rem 0.6rem; }
    form { margin: 0 0.75rem 0.75rem; }
  }
  /* Na mobile je oznámenie hore, dole by zakrylo odpovede. */
  @media (max-width: 720px), (max-height: 520px) {
    .bubble { inset: max(0.5rem, env(safe-area-inset-top)) auto auto 50%; width: max-content; max-width: min(34rem, 94vw); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; translate: -50% 0; animation-name: drop; }
  }
  @keyframes drop { from { transform: translateY(-4rem); } }
  @media (max-height: 520px) {
    header { padding-top: 0.35rem; }
    .tabs button { min-height: 2rem; }
    .close { height: 2.25rem; }
    .readers { padding-top: 0.2rem; font-size: 0.85rem; }
    .list { padding-block: 0.4rem; gap: 0.5rem; }
    form { margin-bottom: 0.5rem; }
    form input { min-height: 2.4rem; }
  }
</style>
