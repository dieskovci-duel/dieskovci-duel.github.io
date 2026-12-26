<script lang="ts">
  import { onMount } from 'svelte';
  import gsap from 'gsap';
  import qrcode from 'qrcode-generator';
  import { MAX_TEAM, RULES, type Difficulty, type Format, type Side } from '../lib/engine.ts';
  import ChatButton from './ChatButton.svelte';
  import { session } from '../lib/session.svelte.ts';
  import { TEAM } from '../lib/ui.ts';

  const levels: [Difficulty, string][] = [['easy', 'Ľahké'], ['mix', 'Mix'], ['hard', 'Ťažké']];
  const formats: [Format, string][] = [['full', 'Ako v televízii'], ['short', 'Kratší']];

  let root: HTMLElement;
  let names = $state(['', '']);
  let error = $state('');
  let copied = $state(false);

  const link = $derived(`${location.origin}${location.pathname}#${session.code}`);
  const localOnly = ['localhost', '127.0.0.1'].includes(location.hostname);
  const qr = $derived.by(() => {
    if (session.mode !== 'host') return null;
    const code = qrcode(0, 'M');
    code.addData(link);
    code.make();
    const size = code.getModuleCount();
    let path = '';
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    return { size, path };
  });
  const team = (side: Side) => session.lobby.players.filter((p) => p.side === side);
  const ready = $derived(team(0).length > 0 && team(1).length > 0);
  const connecting = $derived(session.isOnline && session.link === 'connecting');

  // Tímy nastúpia každý zo svojej strany.
  onMount(() => {
    const mm = gsap.matchMedia(root);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const from = { opacity: 0, duration: 0.5, ease: 'power3.out', clearProps: 'transform,opacity' };
      gsap.from('.t0 .in', { ...from, x: -60, stagger: 0.05 });
      gsap.from('.t1 .in', { ...from, x: 60, stagger: 0.05 });
      gsap.from('.invite', { ...from, scale: 0.9, delay: 0.1 });
    });
    return () => mm.revert();
  });

  function add(e: SubmitEvent, side: Side) {
    e.preventDefault();
    session.addPlayer(names[side], side);
    names[side] = '';
    error = '';
  }

  function begin() {
    // Rozpísané meno sa berie ako pridané, nech ho netreba potvrdzovať.
    ([0, 1] as const).forEach((side) => {
      if (names[side].trim()) session.addPlayer(names[side], side);
      names[side] = '';
    });
    error = ready ? session.begin() : 'Každý tím potrebuje aspoň jedného hráča.';
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      prompt('Odkaz na hru', link);
    }
  }
</script>

<main class="stacked" bind:this={root} style="--seam: 50">
  <div class="halves" aria-hidden="true"><div class="half left"></div><div class="half right"></div></div>

  <header class="bar">
    <button class="quiet" onclick={() => session.leave()}>Odísť</button>
    <h1>Kto hrá?</h1>
    <div class="talk"><ChatButton /></div>
  </header>

  <div class={['stage', { online: session.isOnline }]}>
    {#each [0, 1] as const as side}
      <section class={['team', `t${side}`, { lower: side === 1 }]}>
        <h2 class="in">
          {TEAM[side]}
          <small>1. kolo: {team(side).some((p) => p.dyslexic) ? RULES.rapidSecondsDyslexic : RULES.rapidSeconds} sekúnd</small>
        </h2>
        <!-- Zostava má vždy štyri riadky: hráčov, pole na ďalšieho a voľné miesta. -->
        <ul>
          {#each team(side) as p (p.id)}
            <li class={{ in: true, away: session.isOnline && !session.online.includes(p.device) }}>
              <span>{p.name}</span>
              {#if session.isHost || p.device === session.device}
                <label class="chip">
                  <input type="checkbox" checked={p.dyslexic} onchange={(e) => session.setDyslexic(p.id, e.currentTarget.checked)} />
                  Dyslektik
                </label>
                <button class="remove" aria-label="Odobrať: {p.name}" onclick={() => session.removePlayer(p.id)}>✕</button>
              {:else if p.dyslexic}
                <em class="chip on">Dyslektik</em>
              {/if}
            </li>
          {/each}
        </ul>
        {#if team(side).length < MAX_TEAM}
          <form class="in" onsubmit={(e) => add(e, side)}>
            <input bind:value={names[side]} maxlength="14" autocomplete="off" disabled={connecting && session.mode === 'client'}
              aria-label="Meno hráča, {TEAM[side]}" placeholder="Meno hráča" />
            <button type="submit" disabled={connecting && session.mode === 'client'}>Pridať</button>
          </form>
        {/if}
        {#each { length: Math.max(0, MAX_TEAM - 1 - team(side).length) }}
          <div class="free in" aria-hidden="true">Voľné miesto</div>
        {/each}
      </section>
    {/each}

    {#if session.isOnline}
      <aside class={['invite', { host: !!qr }]}>
        <div class="code">
          <p>Kód hry</p>
          <strong>{session.code}</strong>
        </div>
        {#if qr}
          <svg class="qr" viewBox="-2 -2 {qr.size + 4} {qr.size + 4}" role="img" aria-label="QR kód s odkazom na hru">
            <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff" /><path d={qr.path} fill="#17111f" />
          </svg>
          <button class="copy" onclick={copy}>{copied ? 'Skopírované' : 'Kopírovať odkaz'}</button>
          {#if localOnly}<p class="local">Odkaz bude ostatným fungovať až z webovej adresy hry.</p>{/if}
        {/if}
      </aside>
    {/if}
  </div>

  {#if session.isHost}
    <div class="console">
      <fieldset class="level">
        <legend>Obtiažnosť</legend>
        <div class="choices">
          {#each levels as [value, label]}
            <label><input type="radio" name="level" {value} checked={session.lobby.difficulty === value} onchange={() => session.configure({ difficulty: value })} /><span>{label}</span></label>
          {/each}
        </div>
      </fieldset>
      <fieldset class="length">
        <legend>Dĺžka</legend>
        <div class="choices">
          {#each formats as [value, label]}
            <label><input type="radio" name="format" {value} checked={session.lobby.format === value} onchange={() => session.configure({ format: value })} /><span>{label}</span></label>
          {/each}
        </div>
      </fieldset>
      <div class="go">
        {#if error}<p role="alert">{error}</p>{/if}
        <button class="btn start" onclick={begin}>Začať duel</button>
      </div>
    </div>
  {:else}
    <p class="console wait" role="status">{connecting ? 'Pripájam sa k hre…' : 'Pridaj sa do tímu. Hru spustí hostiteľ.'}</p>
  {/if}
</main>

<style>
  main { --row: clamp(2.9rem, 7.4svh, 4rem); position: relative; min-height: 100%; display: grid; grid-template: auto minmax(max-content, 1fr) auto / minmax(0, 1fr); }

  .talk { justify-self: end; }
  .stage {
    position: relative; width: min(80rem, 100%); margin: 0 auto; padding: clamp(1rem, 4svh, 2.5rem) clamp(1.25rem, 4vw, 3.5rem);
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; column-gap: clamp(3.5rem, 11vw, 11rem);
  }
  .stage.online { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: clamp(1rem, 3vw, 3rem); }
  .online .t0 { grid-area: 1 / 1; }
  .online .invite { grid-area: 1 / 2; }
  .online .t1 { grid-area: 1 / 3; }

  .team { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.55rem; }
  .t0 { --c: var(--p0); }
  .t1 { --c: var(--p1); }
  h2 { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 1rem; margin-bottom: 0.35rem; font: 900 clamp(2.5rem, min(9svh, 6vw), 5rem) / 0.95 var(--display); }
  small { font: 600 1.05rem/1.2 var(--text); }
  ul { display: contents; list-style: none; }
  li, form, .free { min-height: var(--row); border-radius: 10px; }
  li { display: flex; align-items: center; column-gap: 0.5rem; padding-left: 1.1rem; background: var(--c); color: var(--studio); font-size: 1.2rem; font-weight: 800; animation: arrive 0.4s cubic-bezier(0.3, 1.6, 0.5, 1); }
  li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  li.away { opacity: 0.55; }
  @keyframes arrive { from { transform: scale(0.94); } }

  .chip { flex: none; position: relative; padding: 0.15em 0.65em 0.2em; border: 2px solid rgb(23 17 31 / 0.4); border-radius: 8px; font-size: 0.95rem; font-style: normal; font-weight: 650; }
  .chip input { position: absolute; inset: -0.6rem -0.3rem; width: auto; height: auto; margin: 0; opacity: 0; cursor: pointer; }
  .chip:has(:checked), .chip.on { background: var(--studio); border-color: var(--studio); color: var(--cream); }
  .chip:has(:focus-visible) { outline: 3px solid var(--cream); outline-offset: 2px; }
  em.chip { margin-right: 0.9rem; }
  .remove { flex: none; align-self: stretch; width: 3rem; margin-left: -0.5rem; border: 0; border-radius: 10px; background: none; font-size: 1rem; }
  .remove:hover { background: rgb(23 17 31 / 0.18); }

  form { display: grid; grid-template-columns: minmax(0, 1fr) auto; background: var(--studio); border: 2px solid var(--c); }
  form:focus-within { border-color: var(--cream); }
  form input { min-width: 0; background: none; border: 0; outline: 0; padding: 0 1rem; font-size: 1.15rem; font-weight: 700; }
  form input::placeholder { color: var(--muted); font-weight: 500; }
  form button { border: 0; border-radius: 8px; background: none; padding: 0 1.2rem; font-weight: 750; }
  form button:hover:not(:disabled) { background: var(--panel); }
  .free { display: grid; align-items: center; padding-left: 1.1rem; background: rgb(23 17 31 / 0.35); color: rgb(255 246 233 / 0.6); }

  .invite { display: grid; justify-items: center; gap: 0.7rem; padding: 1rem 1.4rem 1.1rem; background: var(--studio); border-radius: 14px; text-align: center; }
  .invite p { color: var(--muted); }
  .invite strong { display: block; font: 900 clamp(2.5rem, 8svh, 4.5rem) / 0.95 var(--display); letter-spacing: 0.05em; margin-right: -0.05em; user-select: all; -webkit-user-select: all; }
  .qr { display: block; width: clamp(6rem, 24svh, 13rem); border-radius: 10px; }
  .copy { border: 2px solid var(--line); border-radius: 10px; background: none; padding: 0.45em 1em; font-weight: 700; }
  .copy:hover { background: var(--panel); }
  .local { max-width: 13rem; font-size: 0.9rem; line-height: 1.3; }

  .console {
    position: relative; display: grid; grid-template-columns: 1fr auto 1fr; align-items: end; gap: 1rem 2rem;
    padding: 1rem max(clamp(1.25rem, 4vw, 3.5rem), calc(50% - 40rem + 3.5rem)) max(1.1rem, env(safe-area-inset-bottom)); background: var(--studio);
  }
  .console.wait { display: block; text-align: center; font-weight: 650; padding-block: 1.1rem; }
  .level { grid-area: 1 / 1; justify-self: start; }
  .go { grid-area: 1 / 2; display: grid; justify-items: center; gap: 0.6rem; text-align: center; }
  .length { grid-area: 1 / 3; justify-self: end; }
  fieldset { min-width: 0; border: 0; margin: 0; padding: 0; }
  legend { float: left; width: 100%; padding: 0; margin-bottom: 0.3rem; color: var(--muted); font-size: 0.95rem; }
  .choices { clear: both; display: flex; padding: 3px; background: var(--panel); border-radius: 10px; }
  .choices label { position: relative; flex: 1 1 auto; cursor: pointer; }
  .choices input { position: absolute; opacity: 0; }
  .choices span { display: block; padding: 0.5em 1em; border-radius: 8px; font-weight: 700; text-align: center; white-space: nowrap; }
  .choices label:hover span { background: var(--line); }
  .choices input:checked + span { background: var(--cream); color: var(--studio); }
  .choices input:focus-visible + span { outline: 3px solid var(--cream); outline-offset: 3px; }
  .start { font: 850 clamp(1.9rem, 5svh, 2.75rem) / 1 var(--display); padding: 0.5em 1.5em 0.55em; }

  /* Tablet na výšku: pozvánka je pás nad tímami, mená tak majú celú šírku polovice. */
  @media (min-width: 721px) and (max-width: 1000px) and (min-height: 521px) {
    .stage.online { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-content: center; gap: 2.5rem clamp(3.5rem, 11vw, 11rem); }
    .online .invite { grid-area: 1 / 1 / 2 / 3; justify-self: center; }
    .online .t0 { grid-area: 2 / 1; }
    .online .t1 { grid-area: 2 / 2; }
    .invite.host { grid-template-columns: auto auto; column-gap: 1.5rem; justify-items: start; text-align: left; }
    .invite.host .qr { grid-area: 1 / 1 / 3 / 2; width: 11rem; }
    .invite.host .code { align-self: end; }
    .invite.host .copy { align-self: start; }
    .invite.host .local { grid-column: 1 / -1; max-width: none; }
    .console { column-gap: 1rem; }
    .start { padding-inline: 1.1em; }
  }
  @media (max-width: 720px) {
    main { --row: 2.8rem; grid-template-rows: auto minmax(max-content, 1fr) auto auto auto; }
    .stage, .stage.online { width: 100%; padding: 0; grid-template: minmax(max-content, 1fr) minmax(max-content, 1fr) / minmax(0, 1fr); align-items: stretch; }
    .stage.online { grid-template-rows: auto minmax(max-content, 1fr) minmax(max-content, 1fr); }
    .stage .invite { grid-area: 1 / 1; }
    .stage.online .t0 { grid-area: 2 / 1; }
    .stage.online .t1 { grid-area: 3 / 1; }
    .team { align-content: center; gap: 0.4rem; padding: 0.6rem 1rem; }
    .t1 { padding-top: 2.6rem; }
    h2 { font-size: 2.3rem; margin-bottom: 0.1rem; }
    small { font-size: 1rem; }
    li { font-size: 1.1rem; }

    .invite { margin: 0.9rem 1rem 0; padding: 0.8rem; }
    .invite.host { grid-template-columns: auto minmax(0, 1fr); column-gap: 1rem; row-gap: 0.5rem; justify-items: start; text-align: left; }
    .invite .qr { grid-area: 1 / 1 / 3 / 2; width: 7.5rem; }
    .invite.host .code { align-self: end; }
    .invite strong { font-size: 3rem; }
    .copy { align-self: start; }
    .local { grid-column: 1 / -1; max-width: none; }

    /* Deti konzoly sú priamo v mriežke obrazovky, aby tlačidlo štartu ostalo pri posúvaní dole. */
    .console:not(.wait) { display: contents; }
    fieldset { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0.75rem; width: 100%; padding: 0.45rem 1rem 0; background: var(--studio); }
    fieldset.level { grid-area: 3 / 1; padding-top: 0.8rem; }
    fieldset.length { grid-area: 4 / 1; }
    legend { float: left; width: auto; margin: 0; font-size: 1rem; }
    .choices { min-width: 14.5rem; }
    .choices span { padding: 0.4em 0.7em; }
    .go { grid-area: 5 / 1; position: sticky; bottom: 0; z-index: 4; justify-items: stretch; padding: 0.7rem 1rem max(0.8rem, env(safe-area-inset-bottom)); background: var(--studio); }
    .start { font-size: 2rem; }
  }
  /* Na nízkom mobile ustúpia voľné miesta, nech je vidno oba tímy. */
  @media (max-width: 720px) and (max-height: 760px) { .free { display: none; } }
  @media (min-width: 721px) and (max-height: 520px) {
    main { --row: 2.35rem; }
    .bar { padding-block: 0; }
    .bar h1 { font-size: 1.5rem; }
    .stage { padding-block: 0.5rem; }
    .team { gap: 0.3rem; }
    h2 { font-size: 1.8rem; margin: 0; }
    small { font-size: 0.9rem; }
    li, form input { font-size: 1rem; }
    .chip { font-size: 0.85rem; }
    .invite { gap: 0.4rem; padding: 0.5rem 0.9rem 0.6rem; }
    .invite p { font-size: 0.9rem; line-height: 1.1; }
    .invite strong { font-size: 2rem; }
    .copy { padding: 0.2em 0.8em; font-size: 0.95rem; }
    .local { display: none; }
    .console { padding-block: 0.5rem; align-items: center; gap: 0.5rem 1rem; }
    .console.wait { padding-block: 0.6rem; }
    legend { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
    .choices span { padding: 0.35em 0.7em; font-size: 0.95rem; }
    .start { font-size: 1.5rem; padding: 0.4em 1em 0.45em; }
  }
</style>
