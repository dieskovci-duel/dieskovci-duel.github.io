<script lang="ts">
  import { tick } from 'svelte';
  import { CATEGORY_MIN, FAMILY, OWN } from '../lib/engine.ts';
  import { same, similar } from '../lib/categories.ts';
  import { bankCategories } from '../lib/questions.ts';
  import { save, saved } from '../lib/storage.svelte.ts';

  let { onback }: { onback: () => void } = $props();
  let form: HTMLFormElement;
  let catInput: HTMLInputElement;
  let q = $state('');
  /** Prvá odpoveď je správna. */
  let answers = $state(['', '', '', '']);
  let error = $state('');
  let added = $state('');
  /** Po neúspešnom pokuse sa vyznačia prázdne polia. */
  let tried = $state(false);

  let cat = $state(FAMILY);
  /** Názov, ktorý je už vybraný alebo potvrdený. */
  let settled = $state(FAMILY);
  /** Podobná kategória, na ktorú sa hra práve pýta. */
  let asking = $state('');
  let open = $state(false);
  let active = $state(-1);

  const EXAMPLE = 'V ktorom roku sa brali starí rodičia?';
  const clean = (x: string) => x.trim().replace(/\s+/g, ' ');
  const title = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

  const known = $derived([...new Set([FAMILY, ...bankCategories, ...saved.own.map((x) => x.cat)])]);
  const close = $derived(similar(cat, known));
  /** Kým hráč nič nenapíše, ponúkne sa všetko. */
  const offered = $derived(!clean(cat) || clean(cat) === settled ? known : close);
  const fresh = $derived(!!clean(cat) && !known.includes(clean(cat)) && (clean(cat) === settled || !close.length));
  const groups = $derived(
    known
      .map((name) => {
        const items = saved.own.filter((x) => x.cat === name);
        const ready = items.filter((x) => !saved.retired.includes(x.id)).length;
        return { name, items, missing: bankCategories.includes(name) ? 0 : Math.max(0, CATEGORY_MIN - ready) };
      })
      .filter((g) => g.items.length),
  );

  const fields = () => [...form.querySelectorAll('textarea')];
  const empty = (el: HTMLTextAreaElement) => !el.value.trim();

  /** Rozhodne o kategórii. Vráti false, keď je prázdna alebo treba potvrdiť podobnú. */
  function settle(): boolean {
    const text = clean(cat);
    asking = '';
    if (!text) return false;
    if (text !== settled) {
      const found = same(text, known);
      if (!found && close.length) {
        asking = close[0];
        return false;
      }
      settled = found ?? title(text);
    }
    cat = settled;
    return true;
  }

  function choose(name: string) {
    cat = settled = name;
    asking = error = '';
    open = false;
    (fields().find(empty) ?? fields()[0]).focus();
  }

  async function confirm() {
    await tick();
    form.querySelector<HTMLButtonElement>('.ask .btn')?.focus();
  }

  function oncatkey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'Escape') open = false;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      open = true;
      const n = offered.length;
      if (n) active = e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n : active) - 1;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && offered[active]) choose(offered[active]);
      else if (settle()) choose(settled);
      else if (asking) {
        open = false;
        void confirm();
      }
    }
  }

  function add(e: SubmitEvent) {
    e.preventDefault();
    added = '';
    if (!settle()) {
      open = false;
      error = asking ? 'Najprv potvrď kategóriu.' : 'Vyber alebo napíš kategóriu.';
      if (asking) void confirm();
      else {
        tried = true;
        catInput.focus();
      }
      return;
    }
    const [a, ...wrong] = answers.map(clean);
    const missing = fields().find(empty);
    if (missing) {
      tried = true;
      error = 'Vyplň otázku aj všetky štyri odpovede.';
      missing.focus();
      return;
    }
    if (new Set([a, ...wrong].map((x) => x.toLowerCase())).size < 4) {
      error = 'Všetky štyri odpovede musia byť rôzne.';
      return;
    }
    saved.own.push({ id: `${OWN}${Date.now()}`, q: clean(q), a, wrong, cat: settled, level: 2 });
    save();
    q = error = '';
    answers = ['', '', '', ''];
    tried = false;
    added = settled;
    fields()[0].focus();
  }

  /** Enter prejde na ďalšie prázdne pole, z posledného otázku pridá. */
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.isComposing || !(e.target instanceof HTMLTextAreaElement)) return;
    e.preventDefault();
    const all = fields();
    const at = all.indexOf(e.target);
    const next = [...all.slice(at + 1), ...all.slice(0, at)].find(empty);
    if (next) next.focus();
    else form.requestSubmit();
  }

  function remove(id: string) {
    saved.own = saved.own.filter((x) => x.id !== id);
    save();
  }

  function restore() {
    saved.retired = [];
    save();
  }
</script>

<header class="bar">
  <button class="quiet" onclick={onback}>Späť</button>
  <h1>Vlastné otázky</h1>
</header>
<main>
  <!-- Formulár vyzerá ako otázka v dueli. Popis nad poľom je zároveň jeho názov. -->
  <form bind:this={form} onsubmit={add} oninput={() => { error = added = ''; }} novalidate style="--seam: 50">
    <div class="halves" aria-hidden="true"><div class="half left"></div><div class="half right"></div></div>
    <div class="pick">
      <label class="field category">
        <span class="name">{fresh ? 'Nová kategória' : 'Kategória'} <i aria-hidden="true">▾</i></span>
        <input
          bind:this={catInput} bind:value={cat} maxlength="20" autocomplete="off" enterkeyhint="next"
          role="combobox" aria-expanded={open && offered.length > 0} aria-controls="cats" aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `cat-${active}` : undefined} aria-invalid={tried && !clean(cat)}
          onfocus={(e) => { open = true; active = -1; e.currentTarget.select(); }}
          onclick={() => (open = true)}
          oninput={() => { open = true; active = -1; asking = ''; }}
          onblur={() => { open = false; settle(); }}
          onkeydown={oncatkey}
        />
      </label>
      <!-- Ponuka zakryje otázku ako tabuľa v dueli. pointerdown nesmie vziať poľu fokus, inak by sa zavrela pred kliknutím. -->
      <div class="cats" id="cats" role="listbox" aria-label="Kategórie" tabindex="-1" hidden={!open || !offered.length} onpointerdown={(e) => e.preventDefault()}>
        {#each offered as name, i (name)}
          <button type="button" role="option" id="cat-{i}" tabindex="-1" aria-selected={i === active} class={{ on: i === active, now: name === settled }} onclick={() => choose(name)}>{name}</button>
        {/each}
      </div>
      {#if asking}
        <div class="ask" role="alert">
          <p>Kategória {asking} už existuje. Patrí otázka do nej?</p>
          <div>
            <button type="button" class="btn" onclick={() => choose(asking)}>Áno, patrí tam</button>
            <button type="button" class="quiet" onclick={() => choose(title(clean(cat)))}>Nie, nová kategória {title(clean(cat))}</button>
          </div>
        </div>
      {/if}
    </div>
    <label class="field question">
      <span class="name">Otázka</span>
      <span class="grow" data-value={q || EXAMPLE}>
        <textarea bind:value={q} {onkeydown} rows="1" maxlength="140" enterkeyhint="next" placeholder={EXAMPLE} aria-invalid={tried && !q.trim()}></textarea>
      </span>
    </label>
    {#each answers as answer, i}
      <label class={['field', { right: i === 0 }]}>
        <span class="name"><i aria-hidden="true">{i ? '✕' : '✓'}</i>{i ? 'Nesprávna' : 'Správna'}</span>
        <span class="grow" data-value={answer}>
          <textarea bind:value={answers[i]} {onkeydown} rows="1" maxlength="40" enterkeyhint={i === 3 ? 'done' : 'next'} aria-label={i ? `Nesprávna odpoveď ${i}` : 'Správna odpoveď'} aria-invalid={tried && !answer.trim()}></textarea>
        </span>
      </label>
    {/each}
    <div class="foot">
      <p class={{ error }} aria-live="polite">{error || (added ? `Pridaná do kategórie ${added}.` : 'V dueli sa odpovede zamiešajú.')}</p>
      <button class="btn" type="submit">Pridať otázku</button>
    </div>
  </form>

  <section>
    <h2>Pridané otázky{saved.own.length ? `: ${saved.own.length}` : ''}</h2>
    <p>Ostanú len v tomto zariadení. Nová kategória sa na tabuli objaví, keď má aspoň tri otázky.{saved.own.length ? ' Odpovede sa tu neukazujú, aby ich nikto nevidel vopred.' : ''}</p>
    {#each groups as group (group.name)}
      <h3>{group.name} {#if group.missing}<small>{group.missing === 1 ? 'chýba ešte 1 otázka' : `chýbajú ešte ${group.missing} otázky`}</small>{/if}</h3>
      <ul>
        {#each group.items as item (item.id)}
          <li><span>{item.q}</span><button class="quiet" aria-label="Zmazať: {item.q}" onclick={() => remove(item.id)}>Zmazať</button></li>
        {/each}
      </ul>
    {/each}
  </section>

  {#if saved.retired.length}
    <section>
      <h2>Vyradené otázky: {saved.retired.length}</h2>
      <p>V dueli sa už neobjavia.</p>
      <button class="quiet restore" onclick={restore}>Vrátiť všetky do hry</button>
    </section>
  {/if}

  <p class="credit">
    Časť otázok v hre je preložená a upravená z databázy
    <a href="https://opentdb.com" target="_blank" rel="noopener">Open Trivia Database</a>
    pod licenciou <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.sk" target="_blank" rel="noopener">CC BY-SA 4.0</a>.
  </p>
</main>

<style>
  main { max-width: 68rem; margin: 0 auto; padding: 1rem clamp(1rem, 3vw, 2rem) 4rem; }

  form {
    position: relative; isolation: isolate; overflow: hidden; border-radius: 18px;
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(0.6rem, 1.6svh, 1rem);
    padding: clamp(1rem, 5svh, 3rem) clamp(0.75rem, 4vw, 3rem) 0;
  }
  /* Presah o pixel, aby na okraji nepresvital krémový podklad švíka. */
  .halves { z-index: -1; inset: -1px; }
  .field { display: grid; align-content: start; gap: 0.15rem; padding: 0.7rem 1.1rem 0.8rem; background: var(--studio); border: 3px solid transparent; border-radius: 14px; cursor: text; transition: border-color 0.2s; }
  .name { color: var(--muted); font-size: 1rem; font-weight: 650; }
  .name i { margin-right: 0.4em; font-style: normal; }
  .right { border-color: var(--right); }
  .right .name { color: var(--right); }
  .field:has([aria-invalid='true']) { border-color: #ff9a75; }
  .field:focus-within { border-color: var(--cream); }
  .pick { position: relative; z-index: 1; grid-column: 1 / -1; display: grid; justify-items: center; gap: inherit; }
  .category { width: min(26rem, 100%); justify-items: center; text-align: center; }
  .category .name i { margin: 0 0 0 0.2em; }
  .category input { width: 100%; padding: 0; border: 0; outline: 0; background: none; font: 800 clamp(1.8rem, 3.4vw, 2.5rem) / 1.1 var(--display); text-align: center; }
  .cats { position: absolute; top: calc(100% + 0.5rem); left: 0; right: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); gap: 0.5rem; max-height: 21rem; overflow: auto; padding: 0.7rem; background: var(--studio); border: 3px solid var(--cream); border-radius: 14px; }
  .cats[hidden] { display: none; }
  .cats button { min-height: 3.2rem; padding: 0.3rem; border: 0; border-radius: 10px; background: var(--panel); font: 800 1.45rem/1 var(--display); overflow-wrap: anywhere; }
  .cats .now { box-shadow: inset 0 0 0 2px var(--cream); }
  .cats button:hover, .cats .on { background: var(--cream); color: var(--studio); }
  .ask { width: min(34rem, 100%); padding: 0.8rem 1.1rem; display: grid; justify-items: center; gap: 0.5rem; background: var(--studio); border: 3px solid var(--cream); border-radius: 14px; text-align: center; }
  .ask div { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 0.2rem 1rem; }
  .ask p { font-weight: 650; text-wrap: balance; }
  .question { grid-column: 1 / -1; align-content: center; min-height: clamp(8rem, 24svh, 13rem); text-align: center; }

  /* Pole rastie s textom: neviditeľná kópia textu drží výšku. */
  .grow { display: grid; font-size: 1.25rem; font-weight: 650; line-height: 1.25; }
  .question .grow { font: 800 clamp(1.9rem, 4.4vw, 3.4rem) / 1.08 var(--display); }
  .grow::after { content: attr(data-value) ' '; visibility: hidden; }
  .grow::after, textarea { grid-area: 1 / 1; min-width: 0; margin: 0; padding: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  textarea { width: 100%; height: 100%; resize: none; overflow: hidden; border: 0; outline: 0; background: none; font: inherit; color: inherit; text-align: inherit; }
  textarea::placeholder { color: var(--muted); opacity: 0.75; }

  .foot { grid-column: 1 / -1; justify-self: center; width: min(34rem, 100%); margin-top: clamp(0.4rem, 3svh, 2rem); padding: 0.9rem 1.25rem 1.1rem; display: grid; justify-items: center; gap: 0.7rem; background: var(--studio); border-radius: 14px 14px 0 0; text-align: center; }
  .foot .btn { font: 850 clamp(1.6rem, 4svh, 2.1rem) / 1 var(--display); padding: 0.5em 1.4em 0.55em; }
  .error { color: #ffb199; font-weight: 650; }

  section { margin-top: 2.75rem; }
  h2 { margin-bottom: 0.4rem; font: 800 2.2rem/1 var(--display); }
  section p, .credit { max-width: 44rem; color: var(--muted); }
  h3 { margin: 1.6rem 0 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 0.8rem; font: 800 1.6rem/1.1 var(--display); }
  h3 small { color: var(--muted); font: 500 1rem/1.3 var(--text); }
  ul { list-style: none; margin: 0.6rem 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr)); gap: 0.6rem; }
  li { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 0.5rem 0.75rem 0.5rem 1.1rem; background: var(--panel); border-radius: 10px; font-weight: 600; line-height: 1.25; }
  li span { min-width: 0; overflow-wrap: anywhere; }
  li .quiet { flex: none; font-weight: 500; }
  .restore { padding-left: 0; }
  .credit { margin-top: 3.5rem; font-size: 0.95rem; }
  .credit a { color: var(--cream); }

  @media (max-width: 640px) {
    main { padding: 0 0 3rem; }
    form { border-radius: 0; padding-top: 1.25rem; }
    .field { padding: 0.55rem 0.8rem 0.65rem; }
    .field:not(.question) { min-height: 5.6rem; }
    .question { min-height: 9rem; }
    .grow { font-size: 1.1rem; }
    .cats { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.4rem; padding: 0.5rem; }
    .cats button { min-height: 2.9rem; font-size: 1.3rem; }
    section, .credit { padding-inline: 1.25rem; }
  }
  @media (max-height: 520px) {
    form { padding-top: 0.75rem; gap: 0.5rem; }
    .question { min-height: 5.5rem; }
    .question .grow { font-size: 1.7rem; }
    .field { padding-block: 0.35rem 0.45rem; }
    .foot { width: 100%; grid-auto-flow: column; justify-content: center; align-items: center; margin-top: 0; padding-block: 0.5rem; gap: 1.5rem; }
  }
</style>
