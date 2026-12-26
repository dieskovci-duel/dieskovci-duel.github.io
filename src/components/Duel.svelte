<script lang="ts">
  import { untrack } from 'svelte';
  import gsap from 'gsap';
  import ChatButton from './ChatButton.svelte';
  import Clock from './Clock.svelte';
  import Intro from './Intro.svelte';
  import Result from './Result.svelte';
  import Score from './Score.svelte';
  import { RULES, devicesOf, other, sameChoice, verdict, type Choice, type Side, type View } from '../lib/engine.ts';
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
  // ---------- hlasovanie ----------
  // Tím na viacerých zariadeniach: každý voľbu označí a potvrdí. Odošle sa, keď sa zhodnú všetci pripojení.
  const PASS: Choice = { type: 'answer', option: null };
  const ballot = $derived(session.voting && (answering || ['pick', 'stake', 'rapidMark'].includes(view.phase)));
  const step = $derived(`${view.id}:${view.step}`);
  let mark = $state.raw<{ step: string; choice: Choice } | null>(null);
  const cast = $derived(ballot && mine ? session.myVote : null);
  const marked = $derived(ballot && mine && mark?.step === step ? mark.choice : cast);
  const voters = $derived(ballot ? devicesOf(view.players, view.active).filter((d) => session.online.includes(d)).map((device) => {
    const people = teams[view.active!].filter((p) => p.device === device).map((p) => p.name);
    const me = device === session.device;
    return { device, count: people.length, name: me ? (people.length > 1 ? 'Vy' : 'Ty') : people.join(', '), choice: me ? cast : view.votes[device] ?? null };
  }) : []);
  const missing = $derived(voters.filter((v) => !v.choice));
  const total = (list: typeof voters) => list.reduce((sum, v) => sum + v.count, 0);
  /** Kto z tímu hlasuje za danú voľbu. Súperovi sa to neukazuje. */
  const backers = (choice: Choice) => (mine ? voters.filter((v) => v.choice && sameChoice(v.choice, choice)) : []);
  const isMarked = (choice: Choice) => !!marked && sameChoice(marked, choice);

  /** Prvé ťuknutie voľbu označí, druhé ju potvrdí. Kto hrá za tím sám, hlasovať nemusí. */
  function choose(choice: Choice) {
    if (!session.voting) return session.act(choice);
    if (isMarked(choice)) return confirm();
    mark = { step, choice };
    if (cast) session.vote(null);
  }
  function confirm() {
    if (marked && !cast) session.vote(marked);
  }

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
      case 'rapid':
      case 'answer': return you ? (many ? 'Hádate vy' : 'Hádaš ty') : `${many ? 'Hádajú' : 'Háda'} ${who}`;
      case 'rapidMark': return `${who}: ${view.changes.length ? 'správne' : 'nesprávne'}`;
      case 'pick': return view.round === 3
        ? (you ? `${many ? 'Vyberte' : 'Vyber'} súperovi` : `${who} ${many ? 'vyberajú' : 'vyberá'} súperovi`)
        : (you ? `${many ? 'Vyberte' : 'Vyber'} si kategóriu` : `${who} ${many ? 'vyberajú' : 'vyberá'} kategóriu`);
      case 'stake': return you ? `Koľko ${many ? 'stavíte' : 'stavíš'}?` : `${who} ${many ? 'určujú' : 'určuje'} stávku`;
      case 'staked': return `${who} ${many ? 'dávajú' : 'dáva'} do hry ${view.stake} bodov`;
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
    view.question ? `q${view.question.id}` : view.phase === 'staked' ? `stake${view.round}${view.turn}${view.side}`
    : ['pick', 'stake', 'round', 'ready', 'rapidEnd'].includes(view.phase) ? `${view.phase}${view.round}${view.turn}${view.side}` : '',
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

  // Vybraná stávka vyletí do stredu a ostatné zmiznú, aby ju videli všetci.
  $effect(() => {
    if (view.phase !== 'staked' || reducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.killTweensOf('.item');
      gsap.set('.item', { clearProps: 'transform,opacity' });
      const area = root.querySelector('.stakes')!.getBoundingClientRect();
      const tile = root.querySelector('.chosen')!.getBoundingClientRect();
      const scale = Math.min(1.8, (area.width * 0.6) / tile.width);
      gsap.timeline()
        .to('.stake:not(.chosen)', { opacity: 0, scale: 0.6, duration: 0.3 })
        .to('.chosen', {
          x: area.x + area.width / 2 - tile.x - tile.width / 2,
          // Zväčšená kartička rastie nadol, nech nezakryje názov kategórie.
          y: area.y + Math.max(area.height, tile.height * scale) / 2 - tile.y - tile.height / 2,
          scale, duration: 0.6, ease: 'back.out(1.8)',
        }, 0.1)
        .to('.chosen', { rotation: 3, duration: 0.08, repeat: 3, yoyo: true, ease: 'sine.inOut' }, 0.75);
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
      else if (phase === 'staked') play('bet');
      else if (phase === 'answer') play('question');
      else if (phase === 'steal') play('steal');
      else if (phase === 'suspense') play('lock');
      else if (phase === 'reveal' || phase === 'rapidMark') play(view.changes.some((c) => c.delta > 0) ? 'right' : 'wrong');
      if (['ready', 'pick', 'stake', 'answer', 'steal'].includes(phase) && mine && session.isOnline) navigator.vibrate?.(120);
    });
  });

  // Po výmene obrazu ostane kurzor na mieste. Kým sa nepohne, nič nezvýrazňuje.
  let still = $state(false);
  $effect(() => {
    if (scene) still = true;
  });

  function retire() {
    const id = view.question!.id;
    if (retired) saved.retired = saved.retired.filter((x) => x !== id);
    else saved.retired.push(id);
    save();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.repeat || intro || view.paused || view.phase === 'done') return;
    // Čo sa píše do chatu, hru neovláda.
    if (e.target instanceof HTMLInputElement) return;
    // `code` je poloha klávesu, takže čísla fungujú aj na slovenskej klávesnici.
    const digit = /^(?:Digit|Numpad)([0-4])$/.exec(e.code);
    if (digit && answering && can) {
      const option = Number(digit[1]) - 1;
      if (!view.missed.includes(option)) choose({ type: 'answer', option: option < 0 ? null : option });
    }
    if ((e.code === 'Space' || e.code === 'Enter') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (ballot && can) return confirm();
      session.act(view.phase === 'ready' ? { type: 'start' } : { type: 'next' });
    }
  }
</script>

<svelte:window {onkeydown} onpointermove={(e) => { if (e.movementX || e.movementY) still = false; }} />

{#snippet votes(choice: Choice, same = backers(choice))}
  {#if same.length}
    <!-- Na malom políčku je miesto len pre jedno meno. -->
    <span class="votes">
      {#if same.length > 1 && (choice.type !== 'answer' || choice.option === null)}<b>{total(same)} hlasy</b>
      {:else}{#each same as v (v.device)}<b>{v.name}</b>{/each}{/if}
    </span>
  {/if}
{/snippet}

<main bind:this={root} class={{ still }} style="--seam: 50; --floor: {floor === 1 ? 'var(--p1)' : 'var(--p0)'}">
  <div class="halves" aria-hidden="true"><div class="half left"></div><div class="half right"></div></div>

  {#if view.phase === 'done'}
    <Result {view} {names} />
  {:else}
    <header>
      {#each [0, 1] as const as side}
        <div class={['player', { second: side === 1 }]}>
          <span class={['who', { on: view.active === side }]}>{names[side]}</span>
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
        <div class="row">
          {#if view.round > 1}<span class="turn">{Math.min(view.turn + 1, view.turns)} / {view.turns}</span>{/if}
          {#if session.isHost}
            <button class="quiet" onclick={() => session.setPaused(true)}>Pauza</button>
          {:else}
            <button class="quiet" onclick={() => session.leave()}>Odísť</button>
          {/if}
        </div>
        {#if session.isOnline}<span class="code">Kód <b>{session.code}</b></span>{/if}
        <div class="beside"><ChatButton /></div>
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
          <p>{RULES.rapidQuestions} otázok, {view.limit} sekúnd.{teams[view.side].length > 1 ? session.voting ? ' Odpoveď platí, až keď ju potvrdíte všetci.' : ' Odpovedáte spolu, platí prvá odpoveď.' : ''}</p>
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
            <button class={['tile', 'item', { marked: isMarked({ type: 'pick', cat: i }) }]} disabled={!can || !item.left} onclick={() => choose({ type: 'pick', cat: i })}>
              <span class={{ gone: !item.left }}>{item.cat}</span>
              {#if view.round === 2}
                <span class="left" aria-label="Zostáva otázok: {item.left}">
                  {#each [0, 1] as n}<i class={{ used: n >= item.left }}></i>{/each}
                </span>
              {/if}
              {@render votes({ type: 'pick', cat: i })}
            </button>
          {/each}
        </div>
      {:else if view.phase === 'stake' || view.phase === 'staked'}
        <h1 class="category enter">{view.cat}</h1>
        <div class={['stakes', { many: stakes.length > 5 }]}>
          {#each stakes as value}
            <button class={['tile', 'stake', 'item', { chosen: view.phase === 'staked' && value === view.stake, lost: view.phase === 'staked' && value !== view.stake, marked: isMarked({ type: 'stake', value }) }]} disabled={!can || view.phase !== 'stake'} onclick={() => choose({ type: 'stake', value })}>{value}{@render votes({ type: 'stake', value })}</button>
          {/each}
        </div>
      {:else if view.question}
        <div class="question enter">
          {#if view.round > 1}<span class="tag">{view.question.cat}, stávka {view.stake}</span>{/if}
          <h1>{view.question.q}</h1>
        </div>
        <!-- Nová otázka dostane nové tlačidlá, inak by na nich doznievala predošlá odpoveď. -->
        {#key view.question.id}
        <div class="options">
          {#each options as option, i}
            <button
              class={['option', 'item', { missed: option.missed, right: option.right, picked: option.picked, faded: option.faded, marked: isMarked({ type: 'answer', option: i }) }]}
              disabled={!answering || !can || option.missed}
              onclick={() => choose({ type: 'answer', option: i })}
            >
              <kbd>{option.right ? '✓' : option.missed ? '✕' : i + 1}</kbd><span>{option.text}</span>
              {@render votes({ type: 'answer', option: i })}
            </button>
          {/each}
        </div>
        {/key}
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
        {#if ballot && mine}
          <div class="ballot">
            {#if answering || view.phase === 'rapidMark'}
              <button class={['quiet', { marked: isMarked(PASS) }]} disabled={!can || !answering} onclick={() => choose(PASS)}>
                {view.phase === 'steal' ? 'Neriskujem' : 'Neviem'}{@render votes(PASS)}
              </button>
            {/if}
            {#if cast}
              <p class="wait" aria-live="polite">{missing.length ? `Čaká sa na: ${missing.map((v) => v.name).join(', ')}` : 'Hlasy sa líšia'}</p>
            {:else}
              <button class="btn" disabled={!can || !marked || !answering && view.phase === 'rapidMark'} onclick={confirm}>Potvrdiť hlas</button>
            {/if}
          </div>
        {:else if ballot}
          <p class="count">Hlasy: {total(voters) - total(missing)} z {total(voters)}</p>
        {:else if (answering || view.phase === 'rapidMark') && mine}
          <button class="quiet" disabled={!can || !answering} onclick={() => session.act({ type: 'answer', option: null })}>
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
      {#if session.isOnline}<div class="corner"><ChatButton /></div>{/if}
    </footer>
  {/if}

  {#if intro}<Intro {names} ondone={() => (intro = false)} />{/if}

  {#if view.paused}
    <div class="veil" role="alertdialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="box">
        <h2 id="pause-title">Pauza</h2>
        {#if session.isOnline}<p class="rejoin">Kto sa odpojil, vráti sa kódom <strong>{session.code}</strong></p>{/if}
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
  .who { font-weight: 700; font-size: clamp(1.1rem, 2.6svh, 1.75rem); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* Kto má slovo, je vyznačený stále, aj keď sa text dole mení. */
  .who { padding: 0.05em 0.45em 0.1em; margin: 0 -0.45em 0.15em; border-radius: 8px; transition: background-color 0.25s, color 0.25s; }
  .who.on { margin-inline: 0; background: var(--cream); color: var(--studio); }
  .members { display: flex; flex-wrap: wrap; gap: 0.25rem 0.4rem; margin-top: 0.5rem; }
  .second .members { justify-content: flex-end; }
  .members span { white-space: nowrap; padding: 0.05em 0.55em; border-radius: 6px; background: var(--studio); font-size: clamp(0.9rem, 2.2svh, 1.15rem); font-weight: 600; }
  .members .on { background: var(--cream); color: var(--studio); font-weight: 800; }
  .members .away { opacity: 0.5; text-decoration: line-through; }
  .progress { position: relative; grid-column: 2; grid-row: 1; display: grid; justify-items: center; background: var(--studio); border-radius: 10px; padding: 0.5rem 1.1rem 0; }
  .progress strong { font: 850 clamp(1.5rem, 3.6svh, 2.4rem) / 1 var(--display); }
  .progress span { font-weight: 650; font-variant-numeric: tabular-nums; }
  .row { display: flex; align-items: baseline; gap: 0.7rem; }
  .progress .quiet { font-size: 0.95rem; }
  .progress .code { padding-bottom: 0.4rem; color: var(--muted); font-size: 0.95rem; font-weight: 500; line-height: 1.1; white-space: nowrap; }
  .code b { color: var(--cream); font-weight: 750; letter-spacing: 0.04em; user-select: all; -webkit-user-select: all; }
  /* Chat je vpravo dole, na mobile naležato tam nie je miesto, preto je vedľa kola. */
  .beside { display: none; position: absolute; top: 0; left: calc(100% + 0.6rem); }
  .corner { position: absolute; right: 0; bottom: 1rem; }
  .rejoin strong { display: block; font: 900 3.25rem/1.1 var(--display); letter-spacing: 0.05em; user-select: all; -webkit-user-select: all; }

  section { align-self: center; width: min(76rem, 100%); margin: 0 auto; padding: 1.25rem 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(0.6rem, 1.6svh, 1.1rem); }
  .hidden { visibility: hidden; }

  .card { justify-self: center; width: min(46rem, 100%); display: grid; justify-items: center; gap: 1rem; padding: clamp(1.25rem, 4svh, 2.5rem); background: var(--studio); border-radius: 14px; text-align: center; }
  .card h1 { font: 900 clamp(3.25rem, 14svh, 8rem) / 0.9 var(--display); overflow-wrap: anywhere; }
  .card p { font-size: clamp(1.1rem, 2.8svh, 1.6rem); text-wrap: balance; }
  .start { font: 850 clamp(1.6rem, 4svh, 2.4rem) / 1 var(--display); }

  .tile {
    border: 3px solid transparent; border-radius: 14px; background: var(--studio);
    transition: background-color 0.2s, border-color 0.2s, opacity 0.2s;
  }
  .tile:not(:disabled) { border-color: var(--floor); }
  .board { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: clamp(0.5rem, 1.4vw, 1rem); }
  .board .tile { display: grid; grid-template-columns: minmax(0, 100%); place-content: center; justify-items: center; text-align: center; overflow-wrap: anywhere; gap: 0.6rem; min-height: clamp(5rem, 19svh, 10rem); padding: 0.4rem; font: 800 clamp(1.3rem, min(2.7vw, 4.6svh), 2.5rem) / 1 var(--display); }
  .gone { opacity: 0.35; text-decoration: line-through; }
  .left { display: flex; gap: 0.35rem; }
  .left i { width: 0.7rem; height: 0.7rem; border-radius: 50%; background: var(--cream); }
  .left .used { background: var(--line); }
  .category { justify-self: center; padding: 0.15em 0.5em 0.2em; background: var(--studio); border-radius: 14px; font: 900 clamp(2.75rem, min(13svh, 15vw), 7.5rem) / 0.95 var(--display); text-align: center; overflow-wrap: anywhere; }
  .stakes { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: clamp(0.5rem, 1.4vw, 1rem); }
  .stake { min-height: clamp(4rem, 15svh, 8rem); font: 900 clamp(1.8rem, 7svh, 4rem) / 1 var(--display); }

  .stake.lost { opacity: 0.3; }
  .stake.chosen { position: relative; z-index: 1; border-color: var(--floor); background: var(--cream); color: var(--studio); }

  .question { display: grid; place-content: center; justify-items: center; gap: 0.6rem; min-height: clamp(8rem, 26svh, 15rem); padding: 1rem 1.75rem 1.2rem; background: var(--studio); border-radius: 14px; text-align: center; }
  .question h1 { font: 800 clamp(1.9rem, min(5vw, 7.6svh), 4.6rem) / 1.04 var(--display); text-wrap: balance; }
  .tag { font-weight: 650; font-size: clamp(1rem, 2.4svh, 1.4rem); color: var(--muted); }
  .options { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(0.6rem, 1.6svh, 1.1rem); }
  .option {
    display: flex; align-items: center; gap: 0.8em; text-align: left;
    min-height: clamp(3.5rem, 10svh, 6.5rem); padding: 0.4em 1em;
    background: var(--studio); border: 3px solid transparent; border-radius: 14px;
    font-size: clamp(1.15rem, 3.2svh, 2rem); font-weight: 650; line-height: 1.15;
    transition: background-color 0.25s, border-color 0.25s, opacity 0.25s;
  }
  .option:not(:disabled) { border-color: var(--floor); }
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

  /* Hlasy sedia na hornom okraji voľby, takže rozloženie nemenia. */
  .tile, .option { position: relative; }
  .marked:is(.tile, .option):not(:disabled) { border-color: var(--cream); background: var(--panel); }
  .votes { position: absolute; top: 0; right: 0.5rem; max-width: calc(100% - 1rem); translate: 0 -50%; display: flex; gap: 0.25rem; }
  .votes b {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0.05em 0.5em; border-radius: 6px;
    background: var(--cream); color: var(--studio); font: 750 0.9rem/1.4 var(--text); animation: vote 0.3s cubic-bezier(0.3, 1.8, 0.5, 1);
  }
  .stake .votes { inset-inline: 0; max-width: none; justify-content: center; }
  .stake .votes b { padding-inline: 0.35em; }
  @keyframes vote { from { transform: scale(0.4); opacity: 0; } }
  .ballot { display: flex; justify-content: center; align-items: center; gap: 0.5rem 1.5rem; min-height: 2.75rem; max-width: 100%; }
  .ballot .btn { flex: none; padding: 0.35em 1.1em; min-height: 2.75rem; }
  .ballot .btn:disabled { background: var(--line); color: var(--muted); transform: none; }
  .ballot .quiet { display: flex; align-items: center; gap: 0.5rem; min-width: 5.5rem; white-space: nowrap; padding: 0.45em 0.8em; border-radius: 10px; }
  .ballot .votes { position: static; max-width: none; min-width: 0; translate: none; }
  .ballot .marked { outline: 3px solid var(--cream); outline-offset: -3px; background: var(--panel); text-decoration: none; }
  .wait { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .count { color: var(--muted); font-weight: 650; }

  /* Dotykový displej drží :hover až do ďalšieho ťuknutia, preto platí len pre myš. */
  @media (hover: hover) {
    main:not(.still) :is(.tile, .option):not(:disabled):hover { background: var(--panel); }
  }

  footer { display: grid; justify-items: center; }
  /* Keď spodný panel nemá čo ukázať, nie je tam vôbec. */
  footer:not(:has(.middle > *)) .middle { visibility: hidden; }
  footer:not(:has(.middle > *)):not(:has(.corner)) { display: none; }
  .middle { width: min(34rem, 100%); display: grid; justify-items: center; align-content: center; gap: 0.5rem; padding: 0.9rem 1.25rem; min-height: clamp(8.5rem, 22svh, 13rem); text-align: center; background: var(--studio); border-radius: 14px 14px 0 0; }
  .middle .quiet { padding-block: 0.25em; }
  .status { font: 800 clamp(1.5rem, 4.2svh, 2.75rem) / 1 var(--display); text-wrap: balance; }
  .actions { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 0.4rem 1.2rem; }
  .pips { display: flex; gap: 0.35rem; }
  .pips i { width: 1.1rem; height: 0.5rem; border-radius: 3px; background: var(--line); }
  .pips .good { background: var(--right); }
  .pips .bad { background: var(--p0); height: 0.2rem; align-self: center; }

  /* Nízke okno prehliadača na notebooku. */
  @media (min-width: 641px) and (min-height: 521px) and (max-height: 700px) {
    main { padding-top: 0.75rem; }
    section { padding: 0.6rem 0; }
    .question { min-height: 7rem; padding-block: 0.7rem 0.9rem; gap: 0.35rem; }
    .middle { padding-block: 0.6rem; }
  }
  /* Vedľa otvoreného chatu je hra užšia. */
  @media (min-width: 1180px) and (min-height: 521px) {
    :global(.chat-open) .question h1 { font-size: clamp(1.9rem, min(3.7vw, 7svh), 4.6rem); }
  }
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
    /* Možnosti sú vysoké a stále na tom istom mieste nad panelom, otázka zaberie zvyšok. */
    section:has(> .options) { align-self: stretch; grid-template-rows: minmax(min-content, 1fr) auto; }
    .option { min-height: clamp(3.1rem, 8.6svh, 5rem); font-size: 1.1rem; padding-inline: 0.75em; gap: 0.5em; }
    .status { font-size: 1.6rem; }
    /* Na úzkom displeji stačí názov tímu. */
    .members { display: none; }
  }
  @media (max-width: 640px) and (min-height: 521px) {
    .corner { top: 0.4rem; right: 0.4rem; bottom: auto; }
    /* Bez hodín je text v strede panela vedľa chatu, dlhý sa radšej zalomí. */
    .status:not(:has(~ :global(.clock))) { padding-inline: 1.9rem; }
  }
  @media (max-width: 640px) and (max-height: 780px) {
    main { padding-top: 0.75rem; }
    section { padding: 0.4rem 0; gap: 0.45rem; }
    .options { gap: 0.45rem; }
    .question { min-height: 5.5rem; padding: 0.5rem 0.75rem 0.6rem; gap: 0.25rem; }
    .question h1 { font-size: 1.6rem; }
    .board { gap: 0.45rem; }
    .board .tile { min-height: 3.2rem; font-size: 1.4rem; }
    .middle { min-height: 7.9rem; padding-block: 0.6rem; gap: 0.3rem; }
    .middle :global(.num) { font-size: 1.9rem; }
    .status { font-size: 1.4rem; }
  }
  @media (max-width: 640px) and (max-height: 600px) {
    main { padding-top: 0.4rem; }
    .who { padding-block: 0; margin-bottom: 0; }
    .question { min-height: 4.5rem; padding-block: 0.3rem 0.4rem; }
    .question h1 { font-size: 1.45rem; }
    .option { min-height: 2.75rem; }
    .middle { min-height: 6.5rem; padding-block: 0.4rem; gap: 0.2rem; }
    .ballot, .ballot .btn { min-height: 2.4rem; }
  }
  @media (max-height: 520px) {
    .beside { display: block; }
    .corner { display: none; }
    footer:not(:has(.middle > *)) { display: none; }
    main { padding-top: 0.5rem; }
    .progress { grid-template-columns: auto auto; align-items: baseline; gap: 0 0.8rem; padding-top: 0.3rem; }
    /* Naležato je málo výšky: kolo a poradie hore, pauza a kód pod nimi. */
    .row { display: contents; }
    .progress .quiet { padding: 0.1em; }
    .progress .code { padding-bottom: 0; }
    .progress:not(:has(.code)) .quiet, .progress:not(:has(.turn)) strong { grid-column: 1 / -1; }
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
    .option { min-height: clamp(2.6rem, 13.5svh, 4.25rem); font-size: 1.05rem; padding-block: 0.2em; }
    .who { padding-block: 0; margin-bottom: 0; }
    .middle { width: min(44rem, 100%); min-height: 3.6rem; padding: 0.35rem 1rem; gap: 0.1rem 1.25rem; grid-auto-flow: column; align-items: center; justify-content: center; }
    .middle :global(.clock) { width: 9rem; }
    .status { font-size: 1.4rem; }
    .pips { flex-wrap: wrap; width: 7rem; }
  }
</style>
