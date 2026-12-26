<script lang="ts">
  import { onMount } from 'svelte';
  import gsap from 'gsap';
  import confetti from 'canvas-confetti';
  import { play } from '../lib/sound.ts';
  import { verdict, type View } from '../lib/engine.ts';
  import ChatButton from './ChatButton.svelte';
  import { session } from '../lib/session.svelte.ts';
  import { points } from '../lib/ui.ts';

  let { view, names }: { view: View; names: [string, string] } = $props();
  let root: HTMLElement;
  let error = $state('');
  const result = $derived(verdict(view));
  const winner = $derived(result.winner);
  const right = $derived(view.correct.map((c) => c.reduce((x, y) => x + y, 0)));
  const plural = $derived(view.players.filter((p) => p.side === winner).length > 1);

  onMount(() => {
    play('win');
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (winner !== null) {
      const colors = ['#fff6e9', '#ffd23f', winner === 0 ? '#ff6b35' : '#2f7bff'];
      [300, 750, 1300, 2000].forEach((delay, i) =>
        timers.push(setTimeout(() => confetti({
          particleCount: 110, spread: 75, startVelocity: 60, colors, disableForReducedMotion: true,
          angle: i % 2 ? 120 : 60, origin: { x: i % 2 ? 1 : 0, y: 0.85 },
        }), delay)));
    }
    const mm = gsap.matchMedia(root);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('.name', { scale: 0.3, opacity: 0, duration: 0.8, ease: 'elastic.out(1, 0.55)', delay: 0.15 });
      gsap.from('.late', { y: 30, opacity: 0, duration: 0.5, stagger: 0.12, delay: 0.7, ease: 'power3.out' });
    });
    return () => { timers.forEach(clearTimeout); confetti.reset(); mm.revert(); };
  });
</script>

<div class="result" bind:this={root}>
  <p class="lead">{winner === null ? 'Duel sa skončil' : plural ? 'Duel vyhrávajú' : 'Duel vyhráva'}</p>
  <h1 class="name">{winner === null ? 'Remízou' : names[winner]}</h1>
  <p class="late final"><span>{names[0]}</span> <strong>{points(view.scores[0])} : {points(view.scores[1])}</strong> <span>{names[1]}</span></p>
  <p class="late">Správne odpovede {right[0]} : {right[1]}{result.byAnswers ? '. Pri rovnosti bodov rozhodli práve ony.' : ''}</p>
  <div class="late actions">
    {#if session.isHost}
      <button class="btn" onclick={() => (error = session.begin())}>Odveta</button>
      <button class="quiet" onclick={() => session.toLobby()}>Zmeniť hráčov</button>
    {:else}
      <p>Odvetu spustí hostiteľ.</p>
    {/if}
    <button class="quiet" onclick={() => session.leave()}>Odísť</button>
    <ChatButton />
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
</div>

<style>
  .result { position: relative; grid-row: 1 / -1; align-self: center; display: grid; justify-items: center; gap: clamp(1rem, 3svh, 2rem); text-align: center; padding-bottom: 1.25rem; }
  .lead { font-size: clamp(1.25rem, 3.5svh, 2rem); font-weight: 650; }
  .name { font: 900 clamp(4.5rem, 17vw, 17rem) / 0.85 var(--display); overflow-wrap: anywhere; }
  .final { display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; gap: 0.3rem 1.2rem; font-size: 1.25rem; font-weight: 650; }
  .final strong { font: 900 clamp(2.5rem, 7svh, 4.5rem) / 1 var(--display); }
  .actions { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 1.2rem; }
  .actions .btn { font-size: 1.25rem; }
</style>
