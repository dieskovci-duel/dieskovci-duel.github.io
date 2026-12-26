<script lang="ts">
  import { canRead } from '../lib/chat.ts';
  import { session } from '../lib/session.svelte.ts';

  const fresh = $derived(session.chat.filter((x) =>
    x.kind === 'say' && x.n > session.chatRead && x.device !== session.device && canRead(x, session.players, session.device)).length);
</script>

{#if session.isOnline && session.hasChat}
  <button class="chat-button" aria-label={fresh ? `Chat, nové správy: ${fresh}` : 'Chat'} aria-expanded={session.chatOpen} onclick={() => (session.chatOpen = !session.chatOpen)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5.2 4.3A.5.5 0 0 1 6 21v-4H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z" /></svg>
    {#if fresh}<span>{fresh}</span>{/if}
  </button>
{/if}

<style>
  .chat-button { position: relative; display: grid; place-items: center; width: 2.75rem; height: 2.75rem; padding: 0; border: 0; border-radius: 10px; background: var(--studio); }
  .chat-button:active { background: var(--panel); }
  @media (hover: hover) { .chat-button:hover { background: var(--panel); } }
  svg { width: 1.5rem; fill: none; stroke: var(--cream); stroke-width: 2; stroke-linejoin: round; }
  span { position: absolute; top: -0.2rem; right: -0.2rem; min-width: 1.3rem; padding: 0 0.3rem; border-radius: 1rem; background: #ffd23f; color: var(--studio); font: 800 0.85rem/1.3rem var(--text); text-align: center; }
</style>
