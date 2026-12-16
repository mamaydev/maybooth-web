<script lang="ts">
  import Booth from './lib/components/Booth.svelte';
  import ModeSelect from './lib/components/ModeSelect.svelte';
  import { copy } from './lib/copy/id';

  type Screen = 'select' | 'camera' | 'upload';

  let screen = $state<Screen>('select');
</script>

<svelte:head>
  <title>{copy.appName} — Booth</title>
</svelte:head>

{#if screen === 'select'}
  <ModeSelect onselect={(mode) => (screen = mode)} />
{:else}
  <Booth initialInput={screen} onback={() => (screen = 'select')} />
{/if}
