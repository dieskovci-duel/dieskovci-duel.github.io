<script lang="ts">
  import { channelsOf, unread } from '../lib/chat.ts';
  import { session } from '../lib/session.svelte.ts';

  const fresh = $derived(channelsOf(session.players, session.device)
    .reduce<number>((sum, c) => sum + unread(session.chat, c, session.device, session.chatRead), 0));
</script>

{#if session.isOnline && session.hasChat && !session.chatOpen}
  <button class="chat-button" aria-label={fresh ? `Chat, nové správy: ${fresh}` : 'Chat'} onclick={() => (session.chatOpen = true)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5.2 4.3A.5.5 0 0 1 6 21v-4H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z" /></svg>
    <span class="label">Chat</span>
    {#if fresh}<span class="new">{fresh}</span>{/if}
  </button>
{/if}

<style>
  .chat-button { position: relative; display: flex; justify-content: center; align-items: center; gap: 0.6rem; min-width: 2.75rem; height: 2.75rem; padding: 0 0.6rem; border: 0; border-radius: 10px; background: var(--studio); font-weight: 750; }
  .chat-button:active { background: var(--panel); }
  @media (hover: hover) { .chat-button:hover { background: var(--panel); } }
  svg { flex: none; width: 1.5rem; fill: none; stroke: var(--cream); stroke-width: 2; stroke-linejoin: round; }
  .new { position: absolute; top: -0.3rem; right: -0.3rem; min-width: 1.3rem; padding: 0 0.3rem; border-radius: 1rem; background: #ffd23f; color: var(--studio); font: 800 0.85rem/1.3rem var(--text); text-align: center; }
  @media (min-width: 1000px) and (min-height: 521px) { .chat-button { height: 3rem; padding: 0 1.2rem 0 1rem; font-size: 1.1rem; } }
  @media (max-width: 999px), (max-height: 520px) { .label { display: none; } }
</style>
