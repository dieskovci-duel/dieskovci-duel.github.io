<script lang="ts">
  import { RULES } from '../lib/engine.ts';
  import { ROUNDS } from '../lib/ui.ts';
  let { onback }: { onback: () => void } = $props();
</script>

<main>
  <button class="quiet back" onclick={onback}>Späť do hry</button>
  <h1>Pravidlá</h1>
  <p>Hrajú dva tímy, v každom jeden až štyria hráči. Tímy sa v ťahoch striedajú a v tíme odpovedajú všetci spolu. Ak má každý svoj mobil, platí odpoveď, ktorá príde prvá. Kto začne, určí žreb.</p>

  {#each [1, 2, 3] as const as round}
    <h2>{ROUNDS[round].name}</h2>
    <p>{ROUNDS[round].text}</p>
  {/each}

  <h2>Dyslektik</h2>
  <p>Kto má pri mene zapnuté Dyslektik, má v 1. kole {RULES.rapidSecondsDyslexic} sekúnd namiesto {RULES.rapidSeconds}. Platí to pre celý jeho tím.</p>

  <h2>Mínusové body</h2>
  <p>Skóre môže klesnúť pod nulu. Kto nestihne odpovedať vo vlastnom ťahu, príde o stávku. Pri súperovej otázke môžeš neriskovať a vtedy nič nestratíš.</p>

  <h2>Víťaz</h2>
  <p>Vyhráva tím s vyšším skóre. Pri rovnosti rozhodne počet správnych odpovedí.</p>

  <h2>Ovládanie na počítači</h2>
  <p>Odpovede vyberáš klávesmi 1 až 4, nulou otázku pustíš. Medzerník pokračuje ďalej.</p>
</main>

<style>
  main { max-width: 40rem; margin: 0 auto; padding: 1.5rem 1.25rem 4rem; }
  h1 { font: 900 clamp(3rem, 9vw, 5rem) / 0.95 var(--display); margin: 0.5rem 0 0.75rem; }
  h2 { font: 800 2rem/1 var(--display); margin: 2rem 0 0.4rem; }
  .back { padding-left: 0; }
</style>
