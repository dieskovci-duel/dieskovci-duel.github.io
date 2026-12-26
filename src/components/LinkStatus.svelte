<script lang="ts">
  import { session } from '../lib/session.svelte.ts';

  const blocking = $derived(session.mode === 'client' && (session.link === 'missing' || session.link === 'ended'));
  const text = $derived.by(() => {
    if (!session.isOnline) return '';
    if (session.link === 'lost') return session.mode === 'host' ? 'Bez spojenia. Skúšam sa pripojiť znova…' : 'Čakám na spojenie s hostiteľom…';
    return '';
  });
</script>

{#if blocking}
  <div class="veil" role="alertdialog" aria-modal="true" aria-labelledby="link-title">
    <div class="box">
      <h2 id="link-title">{session.link === 'ended' ? 'Hra sa skončila' : 'Hra sa nenašla'}</h2>
      <p>{session.link === 'ended' ? 'Hostiteľ hru zatvoril.' : `Kód ${session.code} teraz nikto nehrá. Skontroluj ho a či má hostiteľ hru otvorenú.`}</p>
      <button class="btn" onclick={() => session.leave()}>Na úvod</button>
    </div>
  </div>
{:else if text}
  <p class="toast" role="status">{text}</p>
{/if}

<style>
  .toast {
    position: fixed; z-index: 30; top: max(0.75rem, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%);
    width: max-content; max-width: 92vw; padding: 0.6em 1.1em; border-radius: 10px;
    background: #ffd23f; color: var(--studio); font-weight: 700; text-align: center;
  }
</style>
