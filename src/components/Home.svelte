<script lang="ts">
  import { onMount } from 'svelte';
  import gsap from 'gsap';
  import { CODE_LENGTH, cleanCode } from '../lib/room.ts';
  import { session } from '../lib/session.svelte.ts';
  import { save, saved } from '../lib/storage.svelte.ts';
  import { reducedMotion } from '../lib/ui.ts';

  let { onquestions, onrules }: { onquestions: () => void; onrules: () => void } = $props();
  let root: HTMLElement;
  let code = $state('');
  // Poslednú hru, z ktorej zariadenie odišlo, stačí potvrdiť.
  $effect(() => {
    if (session.back) code = session.back.code;
  });
  const returning = $derived(!!session.back && code === session.back.code);
  let error = $state('');

  onMount(() => {
    const mm = gsap.matchMedia(root);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.fromTo(root, { '--seam': 120 }, { '--seam': 50, duration: 0.9, ease: 'expo.out' });
      gsap.from('.title span', { yPercent: 60, opacity: 0, duration: 0.6, stagger: 0.06, delay: 0.25, ease: 'back.out(1.8)' });
    });
    return () => mm.revert();
  });

  /** Švík sa myšou odtlačí ako v hre: vybraná polovica sa zväčší. */
  function lean(seam: number) {
    if (reducedMotion() || !matchMedia('(hover: hover)').matches) return;
    gsap.to(root, { '--seam': seam, duration: 0.6, ease: 'back.out(1.6)', overwrite: 'auto' });
  }

  function join(e: SubmitEvent) {
    e.preventDefault();
    if (cleanCode(code).length < CODE_LENGTH) {
      error = `Kód má ${CODE_LENGTH} znakov.`;
      return;
    }
    session.join(code);
  }
</script>

<main class="stacked" bind:this={root} style="--seam: 50">
  <div class="halves" aria-hidden="true"><div class="half left"></div><div class="half right"></div></div>

  <h1 class="title" aria-label="Duel">
    {#each 'DUEL' as letter}<span aria-hidden="true">{letter}</span>{/each}
  </h1>

  <section class="here" role="group" aria-labelledby="mode-here" onpointerenter={() => lean(53)} onpointerleave={() => lean(50)}>
    <h2 id="mode-here">Pri jednej obrazovke</h2>
    <p>Všetci hráte na tomto zariadení.</p>
    <button class="btn big" onclick={() => session.startLocal()}>Hrať tu</button>
  </section>

  <section class="online lower" role="group" aria-labelledby="mode-online" onpointerenter={() => lean(47)} onpointerleave={() => lean(50)}>
    <h2 id="mode-online">Každý na svojom mobile</h2>
    <p>Ostatní sa pripoja kódom alebo QR kódom.</p>
    <button class="btn big" onclick={() => session.host()}>Vytvoriť hru</button>
    <form class={{ returning }} onsubmit={join}>
      <input bind:value={code} oninput={() => { code = cleanCode(code); error = ''; }} aria-label="Kód hry" placeholder="Kód hry" onfocus={(e) => e.currentTarget.select()}
        autocomplete="off" autocapitalize="characters" spellcheck="false" />
      <button type="submit">{returning ? 'Vrátiť sa do hry' : 'Pripojiť sa'}</button>
    </form>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>

  <nav>
    <button onclick={onrules}>Pravidlá</button>
    <button onclick={onquestions}>Vlastné otázky</button>
    <button aria-pressed={saved.sound} onclick={() => { saved.sound = !saved.sound; save(); }}>
      Zvuk {saved.sound ? 'zapnutý' : 'vypnutý'}
    </button>
  </nav>
</main>

<style>
  main {
    position: relative; min-height: 100%;
    display: grid; grid-template: 'title title' minmax(0, 1.15fr) 'here online' minmax(0, 1fr) 'nav nav' auto / minmax(0, 1fr) minmax(0, 1fr);
  }
  .title { grid-area: title; place-self: end center; position: relative; display: flex; font: 900 clamp(5rem, min(40svh, 34vw), 30rem) / 0.8 var(--display); letter-spacing: -0.01em; padding-top: 1.25rem; }
  /* Písmená počas nástupu prelietajú ponad tlačidlá, nesmú im brať kliknutia. */
  .title { pointer-events: none; }
  .title span { display: block; }

  section {
    position: relative; align-self: stretch; display: grid; justify-self: center;
    width: 100%; max-width: 34rem; padding: clamp(1.25rem, 4.4svh, 3.5rem) clamp(1.5rem, 4.5vw, 4rem);
    grid-template-columns: minmax(0, 1fr); align-content: start;
  }
  .here { grid-area: here; --c: var(--p0); }
  .online { grid-area: online; --c: var(--p1); }
  h2 { font: 850 clamp(1.9rem, min(5.4svh, 3.4vw), 3.2rem) / 1 var(--display); }
  p { margin: 0.35rem 0 1.1rem; }
  .big { background: var(--c); font: 850 clamp(1.8rem, 4.6svh, 2.6rem) / 1 var(--display); min-height: 4.25rem; padding: 0.4em 1em; }

  /* Pole a tlačidlo tvoria jeden celok. */
  form { display: grid; grid-template-columns: minmax(0, 1fr) auto; margin-top: 0.75rem; background: var(--studio); border: 2px solid var(--c); border-radius: 10px; }
  form:focus-within { border-color: var(--cream); }
  .returning { border-color: var(--cream); }
  input { min-width: 0; min-height: 3rem; background: none; border: 0; outline: 0; padding: 0 0.9rem; font-weight: 750; letter-spacing: 0.1em; }
  input::placeholder { letter-spacing: 0; font-weight: 500; color: var(--muted); }
  form button { border: 0; background: none; padding: 0 1.1rem; font-weight: 750; border-radius: 8px; }
  form button:hover { background: var(--panel); }
  .returning button, .returning button:hover { background: var(--cream); color: var(--studio); }
  .error { margin: 0.5rem 0 0; font-weight: 650; }

  nav { grid-area: nav; position: relative; display: flex; justify-content: center; gap: clamp(0.5rem, 4vw, 3rem); background: var(--studio); padding: 0.35rem 1rem max(0.35rem, env(safe-area-inset-bottom)); }
  nav button { min-height: 3rem; border: 0; border-radius: 10px; background: none; padding: 0 1rem; font-weight: 650; }
  nav button:hover { background: var(--panel); }

  @media (max-width: 720px) {
    main { grid-template: 'title' auto 'here' minmax(max-content, 1fr) 'online' minmax(max-content, 1.15fr) 'nav' auto / minmax(0, 1fr); }
    .title { place-self: center; font-size: min(27svh, 54vw); padding-top: 1.75rem; }
    section { max-width: none; padding: clamp(0.75rem, 2.5svh, 1.5rem) 1.5rem; align-content: center; }
    .online { padding-top: calc(2.4rem + 1svh); }
    h2 { font-size: clamp(1.8rem, 4.4svh, 2.4rem); }
    p { margin: 0.2rem 0 0.8rem; }
    .big { min-height: 3.75rem; }
    nav { gap: 0; padding-inline: 0.25rem; justify-content: space-around; }
    nav button { padding: 0 0.5rem; font-size: 1rem; }
  }
  @media (max-width: 720px) and (max-height: 700px) {
    .title { font-size: 21svh; padding-top: 1rem; }
    section { padding-block: 0.5rem; }
    .online { padding-top: 2.5rem; }
    h2 { font-size: 1.7rem; }
    p { margin: 0 0 0.5rem; }
    .big { min-height: 3.1rem; font-size: 1.7rem; }
    form { margin-top: 0.5rem; }
    input { min-height: 2.75rem; }
    nav { padding-block: 0; }
  }
  @media (min-width: 721px) and (max-height: 520px) {
    main { grid-template-rows: auto minmax(0, 1fr) auto; }
    .title { font-size: 32svh; padding-top: 0.75rem; }
    section { padding-block: 0.75rem 0.5rem; }
    h2 { font-size: 1.6rem; }
    p { margin: 0 0 0.45rem; font-size: 0.95rem; }
    .big { min-height: 2.9rem; font-size: 1.5rem; }
    form { margin-top: 0.45rem; }
    input { min-height: 2.4rem; }
    nav { padding-block: 0; }
    nav button { min-height: 2.6rem; }
  }
</style>
