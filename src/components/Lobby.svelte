<script lang="ts">
  import qrcode from 'qrcode-generator';
  import { MAX_TEAM, RULES, type Difficulty, type Format, type Side } from '../lib/engine.ts';
  import { session } from '../lib/session.svelte.ts';
  import { TEAM } from '../lib/ui.ts';

  const levels: [Difficulty, string][] = [['easy', 'Ľahké'], ['mix', 'Mix'], ['hard', 'Ťažké']];
  const formats: [Format, string][] = [['full', 'Ako v televízii'], ['short', 'Kratší']];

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

<main style="--seam: 50">
  <div class="halves" aria-hidden="true"><div class="half left"></div><div class="half right"></div></div>

  <div class="content">
    <header>
      <button class="quiet" onclick={() => session.leave()}>Odísť</button>
      {#if session.isOnline}
        <div class="invite">
          <p>Kód hry</p>
          <strong>{session.code}</strong>
          {#if session.mode === 'host'}<button class="quiet" onclick={copy}>{copied ? 'Skopírované' : 'Kopírovať odkaz'}</button>{/if}
        </div>
        {#if qr}
          <svg class="qr" viewBox="-2 -2 {qr.size + 4} {qr.size + 4}" role="img" aria-label="QR kód s odkazom na hru">
            <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff" /><path d={qr.path} fill="#17111f" />
          </svg>
        {/if}
      {:else}
        <h1>Kto hrá?</h1>
      {/if}
    </header>

    {#if session.mode === 'host' && localOnly}
      <p class="note">Hra teraz beží len na tomto počítači. Odkaz a QR kód budú pre ostatných fungovať až z jej webovej adresy.</p>
    {/if}

    <div class="teams">
      {#each [0, 1] as const as side}
        <section class="t{side}">
          <h2>{TEAM[side]} <small>{team(side).length}/{MAX_TEAM}</small></h2>
          <ul>
            {#each team(side) as p (p.id)}
              <li class={{ away: session.isOnline && !session.online.includes(p.device) }}>
                <span>{p.name}</span>
                {#if session.isHost || p.device === session.device}
                  <label class="extra">
                    <input type="checkbox" checked={p.dyslexic} onchange={(e) => session.setDyslexic(p.id, e.currentTarget.checked)} />
                    Dyslektik
                  </label>
                  <button class="quiet" aria-label="Odobrať: {p.name}" onclick={() => session.removePlayer(p.id)}>✕</button>
                {:else if p.dyslexic}
                  <em class="extra">Dyslektik</em>
                {/if}
              </li>
            {/each}
          </ul>
          {#if team(side).length < MAX_TEAM}
            <form onsubmit={(e) => add(e, side)}>
              <input bind:value={names[side]} maxlength="14" autocomplete="off" disabled={connecting && session.mode === 'client'}
                aria-label="Meno hráča, {TEAM[side]}" placeholder="Meno hráča" />
              <button class="btn" type="submit" disabled={connecting && session.mode === 'client'}>Pridať</button>
            </form>
          {/if}
        </section>
      {/each}
    </div>

    {#if session.lobby.players.some((p) => p.dyslexic)}
      <p class="note">Tím s dyslektikom má v 1. kole {RULES.rapidSecondsDyslexic} sekúnd namiesto {RULES.rapidSeconds}.</p>
    {/if}

    {#if session.isHost}
      <div class="settings">
        <fieldset>
          <legend>Obtiažnosť</legend>
          {#each levels as [value, label]}
            <label><input type="radio" name="level" {value} checked={session.lobby.difficulty === value} onchange={() => session.configure({ difficulty: value })} /><span>{label}</span></label>
          {/each}
        </fieldset>
        <fieldset>
          <legend>Dĺžka</legend>
          {#each formats as [value, label]}
            <label><input type="radio" name="format" {value} checked={session.lobby.format === value} onchange={() => session.configure({ format: value })} /><span>{label}</span></label>
          {/each}
        </fieldset>
      </div>
      {#if error}<p class="note" role="alert">{error}</p>{/if}
      <button class="btn start" onclick={begin}>Začať duel</button>
    {:else}
      <p class="note" role="status">{connecting ? 'Pripájam sa k hre…' : 'Pridaj sa do tímu. Hru spustí hostiteľ.'}</p>
    {/if}
  </div>
</main>

<style>
  main { position: relative; min-height: 100%; display: grid; justify-items: center; align-items: center; padding: 1.25rem clamp(1rem, 3vw, 3rem) 1.5rem; }
  .content { position: relative; width: min(66rem, 100%); display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; gap: clamp(1rem, 3vh, 1.75rem); }
  header { width: 100%; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 1rem; }
  header > .quiet { justify-self: start; }
  h1 { font: 900 clamp(2.75rem, 9vh, 5rem) / 0.9 var(--display); background: var(--studio); border-radius: 14px; padding: 0.15em 0.5em 0.2em; }
  .invite { background: var(--studio); border-radius: 14px; padding: 0.7rem 1.4rem 0.2rem; text-align: center; }
  .invite strong { display: block; font: 900 clamp(2.75rem, 10vh, 5.5rem) / 0.95 var(--display); letter-spacing: 0.06em; user-select: all; -webkit-user-select: all; }
  .invite:not(:has(button)) { padding-bottom: 0.7rem; }
  .qr { justify-self: end; width: clamp(5.5rem, 22vh, 11rem); border-radius: 10px; }
  .teams { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(0.75rem, 6vw, 6rem); }
  section { display: grid; align-content: start; gap: 0.6rem; background: var(--studio); border-radius: 14px; padding: 1rem; }
  .t0 { --c: var(--p0); }
  .t1 { --c: var(--p1); }
  h2 { font: 850 clamp(1.5rem, 4vh, 2.25rem) / 1 var(--display); display: flex; justify-content: space-between; align-items: baseline; }
  small { font: 600 1rem var(--text); color: var(--muted); }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.4rem; }
  li { display: flex; justify-content: space-between; align-items: center; background: var(--c); color: var(--studio); border-radius: 10px; padding-left: 0.8rem; min-height: 2.6rem; font-weight: 750; }
  li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .extra { flex: none; display: flex; align-items: center; gap: 0.4rem; min-height: 2.6rem; padding-inline: 0.5rem; font-size: 0.95rem; font-style: normal; font-weight: 600; }
  label.extra { cursor: pointer; }
  .extra input { width: 1.15rem; height: 1.15rem; margin: 0; accent-color: var(--studio); color-scheme: light; }
  li em.extra { padding-right: 0.9rem; }
  li.away { opacity: 0.55; }
  li .quiet { color: inherit; text-decoration: none; padding: 0.4em 0.9em; }
  form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; }
  form input { min-width: 0; background: var(--panel); border: 2px solid var(--line); border-radius: 10px; padding: 0.5em 0.7em; }
  form input::placeholder { color: var(--muted); }
  form .btn { padding-inline: 1em; }
  .settings { display: flex; flex-wrap: wrap; justify-content: center; gap: 1rem 2.5rem; }
  fieldset { position: relative; border: 0; margin: 1.7rem 0 0; padding: 0; display: flex; background: var(--studio); border-radius: 10px; }
  legend { position: absolute; top: -1.75rem; left: 0; padding: 0; white-space: nowrap; }
  fieldset label { cursor: pointer; }
  fieldset input { position: absolute; opacity: 0; }
  fieldset span { display: block; padding: 0.6em 1.1em; border-radius: 10px; font-weight: 700; }
  fieldset input:checked + span { background: var(--cream); color: var(--studio); }
  fieldset input:focus-visible + span { outline: 3px solid var(--cream); outline-offset: 3px; }
  .start { font: 850 clamp(1.8rem, 4vw, 2.5rem) / 1 var(--display); padding: 0.55em 1.6em 0.6em; }
  .note { background: var(--studio); border-radius: 10px; padding: 0.6em 1em; text-align: center; }
  @media (max-width: 640px) {
    header { grid-template-columns: auto 1fr auto; gap: 0.5rem; }
    .invite { padding-inline: 0.8rem; }
    .invite strong { font-size: 2.5rem; }
    .teams { grid-template-columns: minmax(0, 1fr); }
    .settings { gap: 0.5rem 1.5rem; }
  }
</style>
