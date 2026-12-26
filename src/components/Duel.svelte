<script lang="ts">
  import { untrack } from 'svelte';
  import gsap from 'gsap';
  import Clock from './Clock.svelte';
  import Intro from './Intro.svelte';
  import Result from './Result.svelte';
  import Score from './Score.svelte';
  import { RULES, other, verdict, type Side, type View } from '../lib/engine.ts';
  import { session } from '../lib/session.svelte.ts';
  import { play } from '../lib/sound.ts';
  import { save, saved } from '../lib/storage.svelte.ts';
  import { ROUNDS, points, reducedMotion, signed, teamName } from '../lib/ui.ts';

  let { view }: { view: View } = $props();
  let root: HTMLElement;
  // Kto sa pripojí uprostred zápasu, úvod nevidí.
  let intro = $state(untrack(() => view.phase === 'round' && view.round === 1 && !view.paused));

  const names = $derived([teamName(view.players, 0), teamName(view.players, 1)] as [string, string]);
  const teams = $derived([0, 1].map((side) => view.players.filter((p) => p.side === side)));
  const right = $derived(view.marks[view.side].filter(Boolean).length);
  const mine = $derived(session.mine(view.active));
  const waiting = $derived(session.pending === `${view.id}:${view.step}`);
  const can = $derived(mine && !waiting && !view.paused && !intro);
  const answering = $derived(view.phase === 'rapid' || view.phase === 'answer' || view.phase === 'steal');
  /** Komu práve patrí scéna. */
  const floor = $derived<Side | null>(
    view.phase === 'done' ? verdict(view).winner
    : view.phase === 'round' ? null
    : view.phase === 'reveal' ? (view.changes.find((c) => c.delta > 0)?.side ?? null)
    : view.active ?? view.side,
  );
  const retired = $derived(!!view.question && saved.retired.includes(view.question.id));
  const stakes = $derived(view.round === 1 ? [] : RULES.stakes[view.round]);
  const options = $derived(view.options.map((text, i) => ({
    text,
    right: view.answer === i,
    missed: view.missed.includes(i),
    picked: view.phase === 'suspense' && view.picked === i,
    faded: view.phase === 'suspense' && view.picked !== i,
  })));

  const status = $derived.by(() => {
    if (view.paused) return 'Pauza';
    const side = view.active ?? view.side;
    const who = names[side];
    const many = teams[side].length > 1;
    // Na vlastnom mobile hra oslovuje priamo hráčov.
    const you = mine && session.isOnline;
    switch (view.phase) {
      case 'ready': return `Na rade: ${who}`;
      case 'rapidMark': return view.changes.length ? 'Správne' : 'Nesprávne';
      case 'pick': return view.round === 3
        ? (you ? `${many ? 'Vyberte' : 'Vyber'} súperovi` : `${who} ${many ? 'vyberajú' : 'vyberá'} súperovi`)
        : (you ? `${many ? 'Vyberte' : 'Vyber'} si kategóriu` : `${who} ${many ? 'vyberajú' : 'vyberá'} kategóriu`);
      case 'stake': return you ? `Koľko ${many ? 'stavíte' : 'stavíš'}?` : `${who} ${many ? 'určujú' : 'určuje'} stávku`;
      case 'steal': return you ? (many ? 'Risknete to?' : 'Riskneš to?') : `${many ? 'Risknú' : 'Riskne'} to ${who}?`;
      case 'suspense': return 'Je to správne?';
      case 'reveal': return view.changes.map((c) => `${names[c.side]} ${signed(c.delta)}`).join(' · ');
      default: return '';
    }
  });

  // Švík sa odtlačí k súperovi: kto má slovo, má väčšiu časť štúdia.
  $effect(() => {
    const seam = floor === null ? 50 : floor === 0 ? 68 : 32;
    const t = gsap.to(root, { '--seam': seam, duration: reducedMotion() ? 0 : 0.7, ease: 'back.out(1.5)' });
    return () => { t.kill(); };
  });

  // Nástup otázky, tabule a stávok.
  const scene = $derived(
    view.question ? `q${view.question.id}` : ['pick', 'stake', 'round', 'ready', 'rapidEnd'].includes(view.phase) ? `${view.phase}${view.round}${view.turn}${view.side}` : '',
  );
  $effect(() => {
    if (!scene || intro || reducedMotion()) return;
    const fast = untrack(() => view.phase === 'rapid');
    const ctx = gsap.context(() => {
      if (root.querySelector('.enter')) gsap.from('.enter', { y: fast ? 16 : 40, opacity: 0, duration: fast ? 0.2 : 0.45, ease: 'power3.out', clearProps: 'transform,opacity' });
      if (root.querySelector('.item')) gsap.from('.item', { y: fast ? 14 : 40, opacity: 0, duration: fast ? 0.2 : 0.4, stagger: fast ? 0.02 : 0.05, delay: fast ? 0 : 0.15, ease: 'back.out(1.5)', clearProps: 'transform,opacity' });
    }, root);
    return () => ctx.revert();
  });

  // Zvuky k zmenám. Opakovaný obraz toho istého kroku zvuk nespustí.
  let heard = -1;
  $effect(() => {
    const { step, phase } = view;
    if (intro) return;
    untrack(() => {
      if (step === heard) return;
      heard = step;
      if (phase === 'round') play('question');
      else if (phase === 'ready' || phase === 'pick') play(view.active === 1 ? 'turn1' : 'turn0');
      else if (phase === 'stake') play('choose');
      else if (phase === 'answer') play('question');
      else if (phase === 'steal') play('steal');
      else if (phase === 'suspense') play('lock');
      else if (phase === 'reveal' || phase === 'rapidMark') play(view.changes.some((c) => c.delta > 0) ? 'right' : 'wrong');
      if (['ready', 'pick', 'stake', 'answer', 'steal'].includes(phase) && mine && session.isOnline) navigator.vibrate?.(120);
    });
  });

  function retire() {
    const id = view.question!.id;
    if (retired) saved.retired = saved.retired.filter((x) => x !== id);
    else saved.retired.push(id);
    save();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.repeat || intro || view.paused || view.phase === 'done') return;
    // `code` je poloha klávesu, takže čísla fungujú aj na slovenskej klávesnici.
    const digit = /^(?:Digit|Numpad)([0-4])$/.exec(e.code);
    if (digit && answering && can) {
      const option = Number(digit[1]) - 1;
      if (!view.missed.includes(option)) session.act({ type: 'answer', option: option < 0 ? null : option });
    }
    if ((e.code === 'Space' || e.code === 'Enter') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      session.act(view.phase === 'ready' ? { type: 'start' } : { type: 'next' });
    }
  }
</script>

<svelte:window {onkeydown} />

<main bind:this={root} style="--seam: 50; --floor: {floor === 1 ? 'var(--p1)' : 'var(--p0)'}">
  <div class="halves" aria-hidden="true"><div class="half left"></div><div class="half right"></div></div>

  {#if view.phase === 'done'}
    <Result {view} {names} />
  {:else}
    <header>
      {#each [0, 1] as const as side}
        <div class={['player', { second: side === 1 }]}>
          <span class="who">{names[side]}</span>
          <Score value={view.scores[side]} />
          {#if teams[side].length > 1}
            <span class="members">
              {#each teams[side] as p (p.id)}
                <span class={{ on: view.active === side, away: session.isOnline && !session.online.includes(p.device) }}>{p.name}</span>
              {/each}
            </span>
          {/if}
        </div>
      {/each}
      <div class="progress">
        <strong>{ROUNDS[view.round].name}</strong>
        {#if view.round > 1}<span>{Math.min(view.turn + 1, view.turns)} / {view.turns}</span>{/if}
        {#if session.isHost}
          <button class="quiet" onclick={() => session.setPaused(true)}>Pauza</button>
        {:else}
          <button class="quiet" onclick={() => session.leave()}>Odísť</button>
        {/if}
      </div>
    </header>

    <section class={{ hidden: intro }}>
      {#if view.phase === 'round'}
        <div class="card enter">
          <h1>{ROUNDS[view.round].name}</h1>
          <p>{ROUNDS[view.round].text}</p>
        </div>
      {:else if view.phase === 'ready'}
        <div class="card enter">
          <h1>{names[view.side]}</h1>
          <p>{RULES.rapidQuestions} otázok, {view.limit} sekúnd.{teams[view.side].length > 1 ? ' Odpovedáte spolu, platí prvá odpoveď.' : ''}</p>
          {#if mine}<button class="btn start" disabled={!can} onclick={() => session.act({ type: 'start' })}>Spustiť čas</button>{/if}
        </div>
      {:else if view.phase === 'rapidEnd'}
        <div class="card enter">
          <h1>{right} z {RULES.rapidQuestions}</h1>
          <p>{names[view.side]} {signed(right * RULES.rapidPoints)}{right === RULES.rapidQuestions ? ` a prémia ${signed(RULES.rapidBonus)}` : ''}</p>
        </div>
      {:else if view.phase === 'pick'}
        <div class="board">
          {#each view.board as item, i}
            <button class="tile item" disabled={!can || !item.left} onclick={() => session.act({ type: 'pick', cat: i })}>
              <span class={{ gone: !item.left }}>{item.cat}</span>
              {#if view.round === 2}
                <span class="left" aria-label="Zostáva otázok: {item.left}">
                  {#each [0, 1] as n}<i class={{ used: n >= item.left }}></i>{/each}
                </span>
              {/if}
            </button>
          {/each}
        </div>
      {:else if view.phase === 'stake'}
        <h1 class="category enter">{view.cat}</h1>
        <div class={['stakes', { many: stakes.length > 5 }]}>
          {#each stakes as value}
            <button class="tile stake item" disabled={!can} onclick={() => session.act({ type: 'stake', value })}>{value}</button>
          {/each}
        </div>
      {:else if view.question}
        <div class="question enter">
          {#if view.round > 1}<span class="tag">{view.question.cat}, stávka {view.stake}</span>{/if}
          <h1>{view.question.q}</h1>
        </div>
        <div class="options">
          {#each options as option, i}
            <button
              class={['option', 'item', { missed: option.missed, right: option.right, picked: option.picked, faded: option.faded }]}
              disabled={!answering || !can || option.missed}
              onclick={() => session.act({ type: 'answer', option: i })}
            >
              <kbd>{option.right ? '✓' : option.missed ? '✕' : i + 1}</kbd><span>{option.text}</span>
            </button>
          {/each}
        </div>
      {/if}
    </section>

    <footer>
      <div class="middle">
        {#if view.round === 1 && view.phase.startsWith('rapid')}
          <div class="pips" aria-label="Správne: {right}">
            {#each { length: RULES.rapidQuestions }, i}
              <i class={{ good: view.marks[view.side][i] === true, bad: view.marks[view.side][i] === false }}></i>
            {/each}
          </div>
        {/if}
        {#if status}<p class="status" aria-live="polite">{status}</p>{/if}
        {#if view.running || view.phase === 'rapidMark'}<Clock {view} />{/if}
        {#if answering && mine}
          <button class="quiet" disabled={!can} onclick={() => session.act({ type: 'answer', option: null })}>
            {view.phase === 'steal' ? `Neriskujem (stávka ${points(view.stake)})` : 'Neviem'}
          </button>
        {:else if session.isHost && ['round', 'rapidEnd', 'reveal'].includes(view.phase)}
          <div class="actions">
            <button class="btn" onclick={() => session.act({ type: 'next' })}>Ďalej</button>
            {#if view.phase === 'reveal'}
              <button class="quiet" aria-pressed={retired} onclick={retire}>{retired ? 'Vyradená, vrátiť' : 'Vyradiť otázku'}</button>
            {/if}
          </div>
        {/if}
      </div>
    </footer>
  {/if}

  {#if intro}<Intro {names} ondone={() => (intro = false)} />{/if}

  {#if view.paused}
    <div class="veil" role="alertdialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="box">
        <h2 id="pause-title">Pauza</h2>
        {#if session.isHost}
          <div class="actions">
            <!-- svelte-ignore a11y_autofocus -->
            <button class="btn" autofocus onclick={() => session.setPaused(false)}>Hrať ďalej</button>
            <button class="quiet" onclick={() => session.toLobby()}>Zrušiť zápas</button>
            <button class="quiet" onclick={() => session.leave()}>Odísť na úvod</button>
          </div>
        {:else}
          <p>Hru pozastavil hostiteľ.</p>
        {/if}
      </div>
    </div>
  {/if}
</main>

<style>
  main {
    position: relative; min-height: 100%; overflow: hidden;
    display: grid; grid-template-rows: auto 1fr auto; grid-template-columns: minmax(0, 1fr);
    padding: max(1.25rem, env(safe-area-inset-top)) clamp(1rem, 3vw, 3rem) 0;
    user-select: none; -webkit-user-select: none;
  }
  header, section, footer { position: relative; }
  header { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: start; gap: 1rem; }
  .player { grid-column: 1; grid-row: 1; display: grid; justify-items: start; min-width: 0; }
  .player.second { grid-column: 3; justify-items: end; text-align: right; }
  .who { font-weight: 700; font-size: clamp(1.1rem, 2.6vh, 1.75rem); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .members { display: flex; flex-wrap: wrap; gap: 0.25rem 0.4rem; margin-top: 0.5rem; }
  .second .members { justify-content: flex-end; }
  .members span { white-space: nowrap; padding: 0.05em 0.55em; border-radius: 6px; background: var(--studio); font-size: clamp(0.9rem, 2.2vh, 1.15rem); font-weight: 600; }
  .members .on { background: var(--cream); color: var(--studio); font-weight: 800; }
  .members .away { opacity: 0.5; text-decoration: line-through; }
  .progress { grid-column: 2; grid-row: 1; display: grid; justify-items: center; background: var(--studio); border-radius: 10px; padding: 0.5rem 1.1rem 0; }
  .progress strong { font: 850 clamp(1.5rem, 3.6vh, 2.4rem) / 1 var(--display); }
  .progress span { font-weight: 650; font-variant-numeric: tabular-nums; }
  .progress .quiet { font-size: 0.95rem; }

  section { align-self: center; width: min(76rem, 100%); margin: 0 auto; padding: 1.25rem 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(0.6rem, 1.6vh, 1.1rem); }
  .hidden { visibility: hidden; }

  .card { justify-self: center; width: min(46rem, 100%); display: grid; justify-items: center; gap: 1rem; padding: clamp(1.25rem, 4vh, 2.5rem); background: var(--studio); border-radius: 14px; text-align: center; }
  .card h1 { font: 900 clamp(3.25rem, 14vh, 8rem) / 0.9 var(--display); overflow-wrap: anywhere; }
  .card p { font-size: clamp(1.1rem, 2.8vh, 1.6rem); text-wrap: balance; }
  .start { font: 850 clamp(1.6rem, 4vh, 2.4rem) / 1 var(--display); }

  .tile {
    border: 3px solid transparent; border-radius: 14px; background: var(--studio);
    transition: background-color 0.2s, border-color 0.2s, opacity 0.2s;
  }
  .tile:not(:disabled) { border-color: var(--floor); }
  .tile:not(:disabled):hover { background: var(--panel); }
  .board { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: clamp(0.5rem, 1.4vw, 1rem); }
  .board .tile { display: grid; grid-template-columns: minmax(0, 100%); place-content: center; justify-items: center; text-align: center; overflow-wrap: anywhere; gap: 0.6rem; min-height: clamp(5rem, 19vh, 10rem); padding: 0.4rem; font: 800 clamp(1.3rem, min(2.7vw, 4.6vh), 2.5rem) / 1 var(--display); }
  .gone { opacity: 0.35; text-decoration: line-through; }
  .left { display: flex; gap: 0.35rem; }
  .left i { width: 0.7rem; height: 0.7rem; border-radius: 50%; background: var(--cream); }
  .left .used { background: var(--line); }
  .category { justify-self: center; padding: 0.15em 0.5em 0.2em; background: var(--studio); border-radius: 14px; font: 900 clamp(2.75rem, min(13vh, 15vw), 7.5rem) / 0.95 var(--display); text-align: center; overflow-wrap: anywhere; }
  .stakes { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: clamp(0.5rem, 1.4vw, 1rem); }
  .stake { min-height: clamp(4rem, 15vh, 8rem); font: 900 clamp(1.8rem, 7vh, 4rem) / 1 var(--display); }

  .question { display: grid; place-content: center; justify-items: center; gap: 0.6rem; min-height: clamp(8rem, 26vh, 15rem); padding: 1rem 1.75rem 1.2rem; background: var(--studio); border-radius: 14px; text-align: center; }
  .question h1 { font: 800 clamp(1.9rem, min(5vw, 7.6vh), 4.6rem) / 1.04 var(--display); text-wrap: balance; }
  .tag { font-weight: 650; font-size: clamp(1rem, 2.4vh, 1.4rem); color: var(--muted); }
  .options { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(0.6rem, 1.6vh, 1.1rem); }
  .option {
    display: flex; align-items: center; gap: 0.8em; text-align: left;
    min-height: clamp(3.5rem, 10vh, 6.5rem); padding: 0.4em 1em;
    background: var(--studio); border: 3px solid transparent; border-radius: 14px;
    font-size: clamp(1.15rem, 3.2vh, 2rem); font-weight: 650; line-height: 1.15;
    transition: background-color 0.25s, border-color 0.25s, opacity 0.25s;
  }
  .option:not(:disabled) { border-color: var(--floor); }
  .option:not(:disabled):hover { background: var(--panel); }
  .option kbd { flex: none; width: 1.1em; font: 850 1.25em/1 var(--display); color: var(--muted); }
  .option.picked { background: var(--cream); color: var(--studio); animation: hold 0.42s ease-in-out infinite alternate; }
  .option.picked kbd { color: inherit; }
  .option.faded { opacity: 0.45; }
  .option.missed { opacity: 0.6; }
  .option.missed span { text-decoration: line-through; text-decoration-thickness: 3px; }
  .option.right { background: var(--right); color: #06250f; animation: land 0.5s cubic-bezier(0.3, 1.8, 0.5, 1); }
  .option.right kbd { color: inherit; }
  @keyframes hold { to { transform: scale(1.025); } }
  @keyframes land { from { transform: scale(0.94); } }

  footer { display: grid; justify-items: center; }
  .middle { width: min(34rem, 100%); display: grid; justify-items: center; align-content: center; gap: 0.5rem; padding: 0.9rem 1.25rem; min-height: clamp(8.5rem, 22vh, 13rem); text-align: center; background: var(--studio); border-radius: 14px 14px 0 0; }
  .middle .quiet { padding-block: 0.25em; }
  .status { font: 800 clamp(1.5rem, 4.2vh, 2.75rem) / 1 var(--display); }
  .actions { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 0.4rem 1.2rem; }
  .pips { display: flex; gap: 0.35rem; }
  .pips i { width: 1.1rem; height: 0.5rem; border-radius: 3px; background: var(--line); }
  .pips .good { background: var(--right); }
  .pips .bad { background: var(--p0); height: 0.2rem; align-self: center; }

  @media (max-width: 640px) {
    header { gap: 0.6rem; }
    .player :global(.score) { font-size: clamp(2rem, 11.5vw, 3rem); }
    .progress { padding-inline: 0.7rem; }
    .board { grid-template-columns: 1fr 1fr; }
    .board .tile { min-height: 4rem; font-size: 1.6rem; gap: 0.35rem; }
    .stakes.many { grid-template-columns: repeat(5, minmax(0, 1fr)); }
    .stake { min-height: 4rem; font-size: 1.9rem; }
    section { padding: 0.75rem 0; }
    .question { min-height: 7.5rem; padding: 0.75rem 1rem 0.9rem; }
    .question h1 { font-size: 1.9rem; }
    .options { grid-template-columns: 1fr; }
    .option { min-height: 3.1rem; font-size: 1.05rem; padding-inline: 0.75em; gap: 0.5em; }
    .status { font-size: 1.6rem; }
    /* Na úzkom displeji stačí názov tímu. */
    .members { display: none; }
  }
  @media (max-width: 640px) and (max-height: 720px) {
    main { padding-top: 0.75rem; }
    section { padding: 0.4rem 0; gap: 0.45rem; }
    .options { gap: 0.45rem; }
    .question { min-height: 5.5rem; padding: 0.5rem 0.75rem 0.6rem; gap: 0.25rem; }
    .question h1 { font-size: 1.6rem; }
    .option { min-height: 2.75rem; }
    .board { gap: 0.45rem; }
    .board .tile { min-height: 3.2rem; font-size: 1.4rem; }
    .middle { min-height: 7.5rem; padding-block: 0.6rem; gap: 0.3rem; }
    .middle :global(.num) { font-size: 1.9rem; }
    .status { font-size: 1.4rem; }
  }
  @media (max-height: 520px) {
    main { padding-top: 0.5rem; }
    .progress { grid-template-columns: auto auto; align-items: baseline; gap: 0 0.8rem; padding-top: 0.3rem; }
    .progress .quiet { grid-column: 1 / -1; padding: 0.1em; }
    .player :global(.score) { font-size: 2.2rem; }
    .members { margin-top: 0.15rem; }
    .members span { font-size: 0.8rem; }
    section { padding: 0.35rem 0; gap: 0.45rem; }
    .card { padding: 0.6rem 1.25rem; gap: 0.4rem; }
    .card h1, .category { font-size: 2.75rem; }
    .card p { font-size: 1rem; }
    .start { font-size: 1.5rem; padding-block: 0.4em; }
    .board { grid-template-columns: repeat(5, minmax(0, 1fr)); }
    .board .tile { min-height: 3.6rem; font-size: 1.25rem; gap: 0.3rem; }
    .stake { min-height: 2.9rem; font-size: 1.6rem; }
    .question { min-height: 0; gap: 0.1rem; padding: 0.35rem 1rem 0.45rem; }
    .question h1 { font-size: 1.6rem; }
    .tag { font-size: 0.9rem; }
    .options { grid-template-columns: 1fr 1fr; }
    .option { min-height: 2.7rem; font-size: 1.05rem; padding-block: 0.2em; }
    .middle { width: min(44rem, 100%); min-height: 3.6rem; padding: 0.35rem 1rem; gap: 0.1rem 1.25rem; grid-auto-flow: column; align-items: center; justify-content: center; }
    .middle :global(.clock) { width: 9rem; }
    .status { font-size: 1.4rem; }
    .pips { flex-wrap: wrap; width: 7rem; }
  }
</style>
