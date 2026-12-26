<script lang="ts">
  import { RULES } from '../lib/engine.ts';
  // Zábery sú odfotené zo skutočnej hry. Keď sa zmení jej vzhľad, treba ich prefotiť.
  import rapid from '../assets/rules/kolo1.webp';
  import board from '../assets/rules/kolo2.webp';
  import steal from '../assets/rules/riskovat.webp';
  import stake from '../assets/rules/kolo3.webp';

  let { onback }: { onback: () => void } = $props();
  const range = (values: readonly number[]) => `${values[0]} až ${values[values.length - 1]}`;
</script>

{#snippet shot(src: string, alt: string, caption: string)}
  <figure>
    <img {src} {alt} width="1328" height="800" />
    <figcaption>{caption}</figcaption>
  </figure>
{/snippet}

<header class="bar">
  <button class="quiet" onclick={onback}>Späť</button>
  <h1>Pravidlá</h1>
</header>
<main>
  <p class="lead">Hrajú dva tímy, v každom jeden až štyria hráči. Kto začne, určí žreb.</p>
  <p class="lead">Pri jednej obrazovke sa tím dohodne nahlas. Keď hráte každý na svojom mobile, o kategórii, stávke aj odpovedi hlasujete: ťukni na svoju voľbu a potvrď ju. Odošle sa, až keď sa zhodnú všetci hráči tímu. Ak sa nezhodnete do konca času, je to ako bez odpovede.</p>

  <section>
    <div class="row">
      <div class="text">
        <h2>1. kolo <small>Otázky na čas</small></h2>
        <p>Každý tím má {RULES.rapidSeconds} sekúnd na {RULES.rapidQuestions} otázok. Ak v ňom hrá dyslektik, má celý tím {RULES.rapidSecondsDyslexic} sekúnd.</p>
        <p>Správna odpoveď je za {RULES.rapidPoints} bodov, chyba nič nestojí. Všetkých {RULES.rapidQuestions} správne pridá ďalších {RULES.rapidBonus}.</p>
      </div>
      {@render shot(rapid, 'Otázka 1. kola so štyrmi odpoveďami, dole beží čas.', 'Čiarky dole ukazujú, ako ste zatiaľ odpovedali.')}
    </div>
  </section>

  <section>
    <div class="row">
      <div class="text">
        <h2>2. kolo <small>Kategóriu si vyberá tím sám</small></h2>
        <p>Tímy sa striedajú. Tím na rade si vyberie kategóriu a staví {range(RULES.stakes[2])} bodov. Otázku uvidí až potom.</p>
        <p>Správna odpoveď stávku pridá, nesprávna ju odoberie.</p>
      </div>
      {@render shot(board, 'Tabuľa s desiatimi kategóriami, z ktorých si tím vyberá.', 'Biele bodky sú otázky, ktoré v kategórii ostávajú.')}
    </div>
    <div class="row">
      <div class="text">
        <h3>Po chybe môže riskovať súper</h3>
        <p>Dostane tú istú otázku za rovnakú stávku. Ak trafí, stávku získa, ak nie, príde o ňu.</p>
        <p>Keď neriskuje, nič nestratí.</p>
      </div>
      {@render shot(steal, 'Oranžoví odpovedali zle, Modrí sa rozhodujú, či budú riskovať.', 'Nesprávna odpoveď je už preškrtnutá.')}
    </div>
  </section>

  <section>
    <div class="row">
      <div class="text">
        <h2>3. kolo <small>Kategóriu vyberá súper</small></h2>
        <p>Stávky sú vyššie, {range(RULES.stakes[3])} bodov.</p>
        <p>Po chybe už súper odpovedať nemôže.</p>
      </div>
      {@render shot(stake, 'Kategória História a desať stávok od 20 do 350 bodov.', 'Súper vybral Históriu, Modrí určujú stávku.')}
    </div>
  </section>

  <section class="end">
    <div class="points">
      <h3>Body</h3>
      <table>
        <thead><tr><td></td><th scope="col">Správne</th><th scope="col">Zle</th><th scope="col">Bez odpovede</th></tr></thead>
        <tbody>
          <tr><th scope="row">1. kolo</th><td class="plus">+{RULES.rapidPoints}</td><td>0</td><td>0</td></tr>
          <tr><th scope="row">2. a 3. kolo</th><td class="plus">+ stávka</td><td class="minus">− stávka</td><td class="minus">− stávka</td></tr>
          <tr><th scope="row">Súperova otázka</th><td class="plus">+ stávka</td><td class="minus">− stávka</td><td>0</td></tr>
        </tbody>
      </table>
      <p>Skóre môže klesnúť aj pod nulu.</p>
    </div>
    <div class="aside">
      <div>
        <h3>Víťaz</h3>
        <p>Vyhráva tím s vyšším skóre. Pri rovnosti rozhodne počet správnych odpovedí.</p>
      </div>
      <div>
        <h3>Klávesy na počítači</h3>
        <ul>
          <li><span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd></span> odpoveď</li>
          <li><span><kbd>0</kbd></span> neviem alebo neriskujem</li>
          <li><span><kbd>Medzerník</kbd></span> ďalej</li>
        </ul>
      </div>
    </div>
  </section>
</main>

<style>
  main { max-width: 76rem; margin: 0 auto; padding: clamp(1.25rem, 4svh, 2.5rem) clamp(1.25rem, 4vw, 3rem) 4rem; }
  .lead { max-width: 44rem; font-size: clamp(1.15rem, 1.7vw, 1.4rem); text-wrap: pretty; }
  .lead + .lead { margin-top: 0.75rem; }
  section { margin-top: clamp(3rem, 9svh, 6rem); display: grid; gap: clamp(2rem, 5svh, 3.5rem); }
  .row { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); align-items: center; gap: 1.25rem clamp(2rem, 5vw, 5rem); }
  .text { display: grid; gap: 0.75rem; }
  .text p { max-width: 32rem; font-size: 1.15rem; }
  h2 { font: 900 clamp(3.5rem, 7vw, 6rem) / 0.9 var(--display); }
  h2 small { display: block; margin-top: 0.35em; font-size: clamp(1.7rem, 2.8vw, 2.3rem); font-weight: 800; line-height: 1; }
  h3 { margin: 0; font: 800 clamp(1.7rem, 2.8vw, 2.3rem) / 1 var(--display); }

  figure { margin: 0; }
  img { display: block; width: 100%; height: auto; border-radius: 14px; }
  figcaption { margin-top: 0.6rem; color: var(--muted); font-size: 1rem; }

  .end { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); align-items: start; gap: 2.5rem clamp(2rem, 5vw, 5rem); padding-top: clamp(2rem, 5svh, 3.5rem); border-top: 2px solid var(--line); }
  .points p { margin-top: 0.8rem; color: var(--muted); }
  table { width: 100%; margin-top: 0.75rem; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { padding: 0.7rem 0.5rem; text-align: right; line-height: 1.2; }
  tr > :first-child { padding-left: 0; text-align: left; }
  tr > :last-child { padding-right: 0; }
  thead th { color: var(--muted); font-weight: 600; font-size: 1rem; vertical-align: bottom; }
  tbody tr { border-top: 1px solid var(--line); }
  tbody th { font-weight: 700; }
  tbody td { font-weight: 700; white-space: nowrap; }
  .plus { color: var(--right); }
  .minus { color: #ff9a75; }
  .aside { display: grid; gap: 2.25rem; }
  .aside p { margin-top: 0.5rem; }
  ul { list-style: none; margin: 0.75rem 0 0; padding: 0; display: grid; gap: 0.6rem; }
  li { display: flex; align-items: center; gap: 0.8rem; }
  li span { display: flex; flex: none; gap: 0.3rem; }
  kbd { min-width: 2.1rem; padding: 0.15em 0.55em 0.2em; border: 2px solid var(--line); border-bottom-width: 4px; border-radius: 8px; background: var(--panel); font: 700 1rem/1.4 var(--text); text-align: center; }

  @media (max-width: 720px) {
    .row, .end { grid-template-columns: minmax(0, 1fr); }
    .text p { font-size: inherit; max-width: none; }
    /* Zábery idú cez celú šírku mobilu, aby sa dali prečítať. */
    figure { margin-inline: calc(-1 * clamp(1.25rem, 4vw, 3rem)); }
    img { border-radius: 0; }
    figcaption { padding-inline: clamp(1.25rem, 4vw, 3rem); }
    th, td { padding-inline: 0.35rem; }
    table { font-size: 1rem; }
    thead th { font-size: 0.95rem; }
  }
</style>
