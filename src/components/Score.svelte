<script lang="ts">
  import gsap from 'gsap';
  import { untrack } from 'svelte';
  import { points } from '../lib/ui.ts';

  let { value }: { value: number } = $props();
  const counter = $state({ shown: untrack(() => value) });
  let el: HTMLElement;

  $effect(() => {
    if (value === untrack(() => counter.shown)) return;
    const count = gsap.to(counter, { shown: value, duration: 0.9, ease: 'power2.out', snap: { shown: 1 } });
    const pop = gsap.fromTo(el, { scale: 1.35 }, { scale: 1, duration: 0.8, ease: 'elastic.out(1, 0.4)' });
    return () => { count.kill(); pop.progress(1).kill(); };
  });
</script>

<span class="score" bind:this={el}>{points(counter.shown)}</span>

<style>
  .score { display: inline-block; font: 900 clamp(3rem, 8svh, 6rem) / 0.85 var(--display); font-variant-numeric: tabular-nums; }
</style>
