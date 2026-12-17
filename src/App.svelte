<script lang="ts">
  import { onMount, type Component } from 'svelte';

  import { loadCatalog } from './lib/catalog/api';
  import { builtinCatalog } from './lib/catalog/builtin';
  import type { Catalog } from './lib/catalog/types';
  import Booth from './lib/components/Booth.svelte';
  import FeedbackDialog from './lib/components/FeedbackDialog.svelte';
  import ModeSelect from './lib/components/ModeSelect.svelte';
  import RoomEntry from './lib/components/RoomEntry.svelte';
  import RoomScreen from './lib/components/RoomScreen.svelte';
  import { copy } from './lib/copy/id';

  type Route =
    | { kind: 'select' }
    | { kind: 'booth'; mode: 'camera' | 'upload' }
    | { kind: 'flipbook' }
    | { kind: 'room-entry' }
    | { kind: 'room'; roomId: string; code: string };

  function codeFromHash(hash: string): string {
    const match = /(?:^#|&)kode=([^&]+)/.exec(hash);
    if (!match?.[1]) {
      return '';
    }
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  function routeFromLocation(): Route {
    if (typeof location === 'undefined') {
      return { kind: 'select' };
    }
    const path = location.pathname.replace(/\/+$/, '') || '/';
    if (path === '/flipbook') {
      return { kind: 'flipbook' };
    }
    if (path === '/room') {
      return { kind: 'room-entry' };
    }
    const match = /^\/room\/([^/]+)$/.exec(path);
    if (match?.[1]) {
      let roomId: string;
      try {
        roomId = decodeURIComponent(match[1]);
      } catch {
        roomId = match[1];
      }
      return {
        kind: 'room',
        roomId,
        code: codeFromHash(location.hash)
      };
    }
    return { kind: 'select' };
  }

  let route = $state<Route>(routeFromLocation());
  let catalog = $state.raw<Catalog>(builtinCatalog);
  let feedbackOpen = $state(false);
  let FlipbookScreen = $state.raw<Component<{ catalog: Catalog; onback: () => void }> | null>(null);

  $effect(() => {
    if (route.kind === 'flipbook' && !FlipbookScreen) {
      void import('./lib/components/FlipbookScreen.svelte')
        .then((module) => {
          FlipbookScreen = module.default;
        })
        .catch(() => {
          FlipbookScreen = null;
        });
    }
  });

  const pageTitle = $derived.by(() => {
    if (route.kind === 'flipbook') {
      return `${copy.appName} — ${copy.modeFlipbookTitle}`;
    }
    if (route.kind === 'room' || route.kind === 'room-entry') {
      return `${copy.appName} — ${copy.modeRoomTitle}`;
    }
    return `${copy.appName} — Booth`;
  });

  onMount(() => {
    let active = true;
    void loadCatalog().then((loaded) => {
      if (active && loaded) {
        catalog = loaded;
      }
    });
    const handlePopState = (): void => {
      route = routeFromLocation();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      active = false;
      window.removeEventListener('popstate', handlePopState);
    };
  });

  function handleModeSelect(mode: 'camera' | 'upload' | 'room' | 'flipbook'): void {
    if (mode === 'room') {
      window.history.pushState(null, '', '/room');
      route = { kind: 'room-entry' };
      return;
    }
    if (mode === 'flipbook') {
      window.history.pushState(null, '', '/flipbook');
      route = { kind: 'flipbook' };
      return;
    }
    route = { kind: 'booth', mode };
  }

  function goHome(): void {
    if (typeof location !== 'undefined' && location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
    route = { kind: 'select' };
  }

  function enterRoom(roomId: string): void {
    window.history.pushState(null, '', `/room/${encodeURIComponent(roomId)}`);
    route = { kind: 'room', roomId, code: '' };
  }
</script>

<svelte:head>
  <title>{pageTitle}</title>
</svelte:head>

{#if route.kind === 'select'}
  <ModeSelect
    onselect={handleModeSelect}
    onfeedback={() => (feedbackOpen = true)}
  />
{:else if route.kind === 'booth'}
  <Booth initialInput={route.mode} {catalog} onback={goHome} />
{:else if route.kind === 'flipbook'}
  {#if FlipbookScreen}
    <FlipbookScreen {catalog} onback={goHome} />
  {:else}
    <p role="status">Memuat flipbook…</p>
  {/if}
{:else if route.kind === 'room-entry'}
  <RoomEntry mode="create" onenter={enterRoom} onback={goHome} />
{:else}
  {#key route.roomId}
    <RoomScreen
      roomId={route.roomId}
      initialCode={route.code}
      {catalog}
      onleave={goHome}
    />
  {/key}
{/if}

<FeedbackDialog open={feedbackOpen} onclose={() => (feedbackOpen = false)} />
