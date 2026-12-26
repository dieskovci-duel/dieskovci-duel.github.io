<script lang="ts">
  import { onMount } from 'svelte';
  import gsap from 'gsap';
  import { play } from '../lib/sound.ts';

  let { names, ondone }: { names: [string, string]; ondone: () => void } = $props();
  let root: HTMLElement;

  onMount(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ onComplete: ondone });
      if (reduced) {
        tl.call(() => play('clash')).to(root, { opacity: 0, duration: 0.3, delay: 1.4 });
        return;
      }
      gsap.set('.word', { opacity: 0 });
      tl.from('.l', { xPercent: -110, duration: 0.5, ease: 'power4.in' }, 0.1)
        .from('.r', { xPercent: 110, duration: 0.5, ease: 'power4.in' }, 0.1)
        .call(() => play('clash'))
        .addLabel('hit')
        .fromTo('.flash', { opacity: 1 }, { opacity: 0, duration: 0.5 }, 'hit')
        .fromTo('.shake', { x: 26, y: -14 }, { x: 0, y: 0, duration: 0.75, ease: 'elastic.out(1.4, 0.13)' }, 'hit')
        .fromTo('.word', { scale: 3.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.32, ease: 'power4.in' }, 'hit+=0.15')
        .to('.name', { opacity: 0.0, duration: 0.2 }, 'hit+=1.15')
        .to('.word', { scale: 0.7, opacity: 0, duration: 0.25, ease: 'power2.in' }, 'hit+=1.2')
        .to('.l', { xPercent: -110, duration: 0.55, ease: 'expo.inOut' }, 'hit+=1.3')
        .to('.r', { xPercent: 110, duration: 0.55, ease: 'expo.inOut' }, 'hit+=1.3');
    }, root);
    return () => ctx.revert();
  });
</script>

<div class="intro" bind:this={root}>
  <div class="shake">
    <div class="side l"><strong class="name">{names[0]}</strong></div>
    <div class="side r"><strong class="name">{names[1]}</strong></div>
    <div class="word" aria-hidden="true">DUEL</div>
  </div>
  <div class="flash"></div>
</div>

<style>
  .intro { position: absolute; inset: 0; z-index: 10; overflow: hidden; }
  .shake { position: absolute; inset: -30px; }
  .side { position: absolute; inset: 0; display: flex; padding: 9svh 9vw; }
  .l { background: var(--p0); clip-path: polygon(0 0, calc(50% + 5vw) 0, calc(50% - 5vw) 100%, 0 100%); align-items: flex-start; }
  .r { background: var(--p1); clip-path: polygon(calc(50% + 5vw) 0, 100% 0, 100% 100%, calc(50% - 5vw) 100%); align-items: flex-end; justify-content: flex-end; }
  .name { font: 900 clamp(2.5rem, 8vw, 8rem) / 1 var(--display); max-width: 45vw; overflow-wrap: anywhere; }
  .l .name { color: var(--studio); }
  .word {
    position: absolute; inset: 0; display: grid; place-items: center;
    font: 900 clamp(9rem, 32vw, 32rem) / 1 var(--display);
    color: var(--cream);
    text-shadow: 0 0.035em 0 var(--studio);
  }
  .flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; }
</style>
