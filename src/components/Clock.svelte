<script lang="ts">
  import type { View } from '../lib/engine.ts';
  import { session } from '../lib/session.svelte.ts';
  import { play } from '../lib/sound.ts';

  let { view }: { view: View } = $props();
  let time = $state(0);
  const seconds = $derived(Math.ceil(time));
  const hurry = $derived(view.running && seconds <= (view.phase === 'rapid' ? 10 : 3));

  // Zariadenie odpočítava samo od posledného obrazu, hostiteľ ho priebežne spresňuje.
  $effect(() => {
    const { time: from, running } = view;
    const at = session.receivedAt;
    let frame = 0;
    const loop = () => {
      time = running ? Math.max(0, from - (performance.now() - at) / 1000) : from;
      if (running) frame = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (hurry && seconds > 0) play('tick');
  });
</script>

<div class={['clock', { hurry, off: !view.running }]}>
  <span class="num">{seconds}</span>
  <span class="track"><span style="transform: scaleX({view.limit ? Math.min(1, time / view.limit) : 0})"></span></span>
</div>

<style>
  .clock { display: grid; justify-items: center; gap: 0.4rem; width: min(26rem, 100%); }
  .num { font: 900 clamp(2.2rem, 6.5svh, 4.25rem) / 0.9 var(--display); font-variant-numeric: tabular-nums; }
  .track { width: 100%; height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; }
  .track span { display: block; height: 100%; background: var(--cream); }
  .off { opacity: 0.5; }
  .hurry .num { animation: beat 0.5s ease-in-out infinite alternate; }
  .hurry .track span { background: #ffd23f; }
  @keyframes beat { to { transform: scale(1.22); color: #ffd23f; } }
  @media (max-height: 520px) { .num { font-size: 1.8rem; } .clock { gap: 0.2rem; } }
</style>
