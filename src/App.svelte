<script lang="ts">
  import { registerSW } from 'virtual:pwa-register';
  import Home from './components/Home.svelte';
  import Lobby from './components/Lobby.svelte';
  import Duel from './components/Duel.svelte';
  import Questions from './components/Questions.svelte';
  import Rules from './components/Rules.svelte';
  import Chat from './components/Chat.svelte';
  import LinkStatus from './components/LinkStatus.svelte';
  import WhoAreYou from './components/WhoAreYou.svelte';
  import { session } from './lib/session.svelte.ts';

  registerSW({ immediate: true });

  let screen = $state<'home' | 'questions' | 'rules'>('home');
  session.restore();
</script>

<svelte:document onvisibilitychange={() => (document.visibilityState === 'visible' ? session.wake() : session.sleep())} />
<svelte:window ononline={() => session.network()} onhashchange={() => session.mode === 'none' && session.restore()} />

{#if session.mode !== 'none'}
  {#if session.view}
    {#key session.view.id}<Duel view={session.view} />{/key}
  {:else}
    <Lobby />
  {/if}
  {#if session.guest && session.view}<WhoAreYou players={session.view.players} />{/if}
  {#if session.isOnline && session.hasChat}<Chat />{/if}
  <LinkStatus />
{:else if screen === 'questions'}
  <Questions onback={() => (screen = 'home')} />
{:else if screen === 'rules'}
  <Rules onback={() => (screen = 'home')} />
{:else}
  <Home onquestions={() => (screen = 'questions')} onrules={() => (screen = 'rules')} />
{/if}
