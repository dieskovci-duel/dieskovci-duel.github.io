<script lang="ts">
  import type { Player } from '../lib/engine.ts';
  import { session } from '../lib/session.svelte.ts';

  let { players }: { players: Player[] } = $props();
  const taken = (p: Player) => session.online.includes(p.device);
</script>

<!-- Kto sa pripojí uprostred duelu z iného zariadenia, vezme si späť svoje meno. -->
<div class="veil" role="dialog" aria-modal="true" aria-labelledby="who-title">
  <div class="box">
    <h2 id="who-title">Kto si?</h2>
    <p>Duel už beží. Vyber svoje meno a hraj ďalej.</p>
    <ul>
      {#each players as p (p.id)}
        <li>
          <button class={{ second: p.side === 1 }} disabled={taken(p)} onclick={() => session.claim(p.id)}>
            {p.name}{#if taken(p)}<small>už hrá</small>{/if}
          </button>
        </li>
      {/each}
    </ul>
    <button class="quiet" onclick={() => (session.guest = false)}>Len sa pozerám</button>
  </div>
</div>

<style>
  .box { width: min(30rem, 100%); padding: 1.5rem 1.25rem 1rem; }
  ul { list-style: none; margin: 0; padding: 0; width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; }
  li button { width: 100%; min-height: 3.6rem; padding: 0.3rem 0.6rem; border: 0; border-radius: 10px; background: var(--p0); color: var(--studio); font-size: 1.15rem; font-weight: 800; overflow-wrap: anywhere; }
  li .second { background: var(--p1); }
  li button:disabled { background: var(--line); color: var(--muted); }
  small { display: block; font-size: 0.9rem; font-weight: 500; }
</style>
