<script lang="ts">
  import { onMount } from 'svelte';

  import { loadCatalog } from './lib/catalog/api';
  import { builtinCatalog } from './lib/catalog/builtin';
  import type { Catalog } from './lib/catalog/types';
  import Booth from './lib/components/Booth.svelte';
  import FeedbackDialog from './lib/components/FeedbackDialog.svelte';
  import ModeSelect from './lib/components/ModeSelect.svelte';
  import { copy } from './lib/copy/id';

  type Screen = 'select' | 'camera' | 'upload';

  let screen = $state<Screen>('select');
  let catalog = $state.raw<Catalog>(builtinCatalog);
  let feedbackOpen = $state(false);

  onMount(() => {
    let active = true;
    void loadCatalog().then((loaded) => {
      if (active && loaded) {
        catalog = loaded;
      }
    });
    return () => {
      active = false;
    };
  });
</script>

<svelte:head>
  <title>{copy.appName} — Booth</title>
</svelte:head>

{#if screen === 'select'}
  <ModeSelect
    onselect={(mode) => (screen = mode)}
    onfeedback={() => (feedbackOpen = true)}
  />
{:else}
  <Booth initialInput={screen} {catalog} onback={() => (screen = 'select')} />
{/if}

<FeedbackDialog open={feedbackOpen} onclose={() => (feedbackOpen = false)} />
