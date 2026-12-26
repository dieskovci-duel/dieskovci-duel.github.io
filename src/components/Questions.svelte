<script lang="ts">
  import { FAMILY } from '../lib/engine.ts';
  import { save, saved } from '../lib/storage.svelte.ts';

  let { onback }: { onback: () => void } = $props();
  let q = $state('');
  let a = $state('');
  let wrong = $state(['', '', '']);
  let error = $state('');

  function add(e: SubmitEvent) {
    e.preventDefault();
    const options = [a, ...wrong].map((x) => x.trim());
    if (!q.trim() || options.some((x) => !x)) {
      error = 'Vyplň otázku, správnu odpoveď aj tri nesprávne.';
      return;
    }
    if (new Set(options.map((x) => x.toLowerCase())).size < 4) {
      error = 'Všetky štyri odpovede musia byť rôzne.';
      return;
    }
    saved.own.push({
      id: `own-${Date.now()}`,
      q: q.trim(),
      a: options[0],
      wrong: options.slice(1),
      cat: FAMILY,
      level: 2,
    });
    save();
    q = a = error = '';
    wrong = ['', '', ''];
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

<main>
  <button class="quiet back" onclick={onback}>Späť do hry</button>
  <h1>Vlastné otázky</h1>
  <p>Ostanú len v tomto zariadení. Zoznam nižšie ukazuje iba znenie, aby neprezradil odpovede. Od troch otázok bude mať zápas aj kategóriu Rodina.</p>

  <form onsubmit={add}>
    <label>Otázka<input bind:value={q} maxlength="140" placeholder="V ktorom roku sa brali starí rodičia?" /></label>
    <label class="right">Správna odpoveď<input bind:value={a} maxlength="40" /></label>
    {#each wrong as _, i}
      <label>Nesprávna {i + 1}<input bind:value={wrong[i]} maxlength="40" /></label>
    {/each}
    <p class="error" role="alert">{error}</p>
    <button class="btn" type="submit">Pridať otázku</button>
  </form>

  {#if saved.own.length}
    <h2>Pridané ({saved.own.length})</h2>
    <ul>
      {#each saved.own as item (item.id)}
        <li><span>{item.q}</span><button class="quiet" onclick={() => remove(item.id)}>Zmazať</button></li>
      {/each}
    </ul>
  {/if}

  {#if saved.retired.length}
    <h2>Vyradené ({saved.retired.length})</h2>
    <p>Tieto otázky sa v dueli už neobjavia.</p>
    <button class="quiet" onclick={restore}>Vrátiť všetky do hry</button>
  {/if}

  <p class="credit">
    Časť otázok v hre je preložená a upravená z databázy
    <a href="https://opentdb.com" target="_blank" rel="noopener">Open Trivia Database</a>
    pod licenciou <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.sk" target="_blank" rel="noopener">CC BY-SA 4.0</a>.
  </p>
</main>

<style>
  main { max-width: 44rem; margin: 0 auto; padding: 1.5rem 1.25rem 4rem; }
  h1 { font: 900 clamp(3rem, 9vw, 5rem) / 0.95 var(--display); margin: 0.5rem 0 0.75rem; }
  h2 { font: 800 2rem/1 var(--display); margin: 2.5rem 0 0.5rem; }
  p { color: var(--muted); }
  .back, main > .quiet { padding-left: 0; }
  form { display: grid; gap: 1rem; margin-top: 1.75rem; justify-items: start; }
  label { display: grid; gap: 0.3rem; width: 100%; font-weight: 650; }
  input { width: 100%; background: var(--panel); border: 2px solid var(--line); border-radius: 10px; padding: 0.65em 0.8em; font-weight: 500; }
  .right input { border-color: var(--right); }
  .error { color: #ffb199; min-height: 1.45em; }
  .credit { margin-top: 3rem; font-size: 0.95rem; }
  .credit a { color: var(--cream); }
  ul { list-style: none; padding: 0; margin: 0; }
  li { display: flex; justify-content: space-between; align-items: center; gap: 1rem; border-bottom: 1px solid var(--line); padding: 0.4rem 0; }
</style>
