<script lang="ts">
  import { onMount } from 'svelte';
  import gsap from 'gsap';
  import { CODE_LENGTH, cleanCode } from '../lib/room.ts';
  import { session } from '../lib/session.svelte.ts';
  import { save, saved } from '../lib/storage.svelte.ts';

  let { onquestions, onrules }: { onquestions: () => void; onrules: () => void } = $props();
  let root: HTMLElement;
  let code = $state('');
  let error = $state('');

  onMount(() => {
    const mm = gsap.matchMedia(root);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.fromTo(root, { '--seam': 120 }, { '--seam': 50, duration: 0.9, ease: 'expo.out' });
      gsap.from('.title span', { yPercent: 60, opacity: 0, duration: 0.6, stagger: 0.06, delay: 0.25, ease: 'back.out(1.8)' });
    });
    return () => mm.revert();
  });

  function join(e: SubmitEvent) {
    e.preventDefault();
    if (cleanCode(code).length < CODE_LENGTH) {
      error = `Kód má ${CODE_LENGTH} znakov.`;
      return;
    }
    session.join(code);
  }
</script>

<main bind:this={root} style="--seam: 50">
  <div class="halves" aria-hidden="true"><div class="half left"></div><div class="half right"></div></div>

  <div class="content">
    <h1 class="title" aria-label="Duel">
      {#each 'DUEL' as letter}<span aria-hidden="true">{letter}</span>{/each}
    </h1>

    <div class="modes">
      <section>
        <h2>Spolu pri jednej obrazovke</h2>
        <button class="btn big" onclick={() => session.startLocal()}>Hrať tu</button>
      </section>
      <section>
        <h2>Každý zo svojho zariadenia</h2>
        <button class="btn big" onclick={() => session.host()}>Vytvoriť hru</button>
        <form onsubmit={join}>
          <input bind:value={code} oninput={() => { code = cleanCode(code); error = ''; }} aria-label="Kód hry" placeholder="Kód hry"
            autocomplete="off" autocapitalize="characters" spellcheck="false" />
          <button class="btn" type="submit">Pripojiť sa</button>
        </form>
        {#if error}<p role="alert">{error}</p>{/if}
      </section>
    </div>

    <div class="links">
      <button class="quiet" onclick={onrules}>Pravidlá</button>
      <button class="quiet" onclick={onquestions}>Vlastné otázky</button>
      <button class="quiet" aria-pressed={saved.sound} onclick={() => { saved.sound = !saved.sound; save(); }}>
        Zvuk: {saved.sound ? 'zapnutý' : 'vypnutý'}
      </button>
    </div>
  </div>
</main>

<style>
  main { position: relative; min-height: 100%; display: grid; place-items: center; padding: 1.5rem; }
  .content { position: relative; width: min(56rem, 100%); display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; gap: clamp(1.25rem, 4vh, 2.5rem); }
  .title { display: flex; font: 900 clamp(5rem, min(38vh, 42vw), 24rem) / 0.8 var(--display); letter-spacing: -0.01em; }
  /* Písmená počas nástupu prelietajú ponad tlačidlá, nesmú im brať kliknutia. */
  .title { pointer-events: none; }
  .title span { display: block; }
  .modes { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; }
  section { background: var(--studio); border-radius: 14px; padding: 1.25rem; display: grid; align-content: start; gap: 0.9rem; }
  h2 { font-size: 1.15rem; font-weight: 700; }
  .big { font: 850 clamp(1.6rem, 3.4vw, 2.25rem) / 1 var(--display); padding: 0.6em 1em 0.65em; }
  form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.6rem; }
  input { min-width: 0; background: var(--panel); border: 2px solid var(--line); border-radius: 10px; padding: 0.5em 0.7em; font-weight: 700; letter-spacing: 0.08em; }
  input::placeholder { letter-spacing: 0; font-weight: 500; color: var(--muted); }
  [role='alert'] { color: #ffb199; }
  .links { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 1.5rem; background: var(--studio); border-radius: 10px; padding: 0 1rem; }
  @media (max-width: 640px) { .modes { grid-template-columns: minmax(0, 1fr); } }
  @media (max-height: 520px) {
    main { padding: 0.75rem 1.5rem; }
    .content { gap: 0.7rem; }
    .title { font-size: 5rem; }
    section { padding: 0.8rem 1rem; gap: 0.6rem; }
    .big { font-size: 1.5rem; }
    .quiet { padding-block: 0.35em; }
  }
</style>
