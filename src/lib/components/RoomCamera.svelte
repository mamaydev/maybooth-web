<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';

  import { copy } from '../copy/id';
  import StatusBanner from './StatusBanner.svelte';

  export type RoomCameraState =
    | 'idle'
    | 'requesting'
    | 'ready'
    | 'denied'
    | 'unavailable';

  interface Props {
    cameraState: RoomCameraState;
    stream?: MediaStream;
    error: string;
    mirror?: boolean;
    onactivate: () => void;
    onretry: () => void;
    onvideo?: (element: HTMLVideoElement | undefined) => void;
    overlay?: Snippet;
  }

  let {
    cameraState,
    stream,
    error,
    mirror = true,
    onactivate,
    onretry,
    onvideo,
    overlay
  }: Props = $props();

  let videoEl: HTMLVideoElement | undefined = $state();

  $effect(() => {
    onvideo?.(videoEl);
  });

  $effect(() => {
    if (!videoEl) {
      return;
    }
    videoEl.srcObject = stream ?? null;
    if (stream) {
      void videoEl.play().catch(() => {
        // Autoplay dapat diblokir; tombol ambil tetap tersedia.
      });
    }
  });

  onDestroy(() => onvideo?.(undefined));
</script>

<section class="stage" aria-labelledby="room-camera-heading" data-testid="room-camera-stage">
  <h2 id="room-camera-heading">{copy.roomCameraHeading}</h2>

  {#if cameraState === 'idle'}
    <div class="placeholder">
      <p>{copy.roomCameraExplain}</p>
      <button type="button" class="primary" data-testid="room-camera-activate" onclick={onactivate}>
        {copy.roomCameraActivate}
      </button>
    </div>
  {:else if cameraState === 'requesting'}
    <p class="requesting" role="status">{copy.roomCameraRequesting}</p>
  {:else if cameraState === 'ready'}
    <div class="video-frame">
      <video
        bind:this={videoEl}
        autoplay
        playsinline
        muted
        aria-label={copy.roomCameraVideoLabel}
        data-testid="room-camera-video"
        style:transform={mirror ? 'scaleX(-1)' : 'none'}
      ></video>
      {#if overlay}
        {@render overlay()}
      {/if}
    </div>
    <p class="ready" role="status">{copy.roomCameraReady}</p>
  {:else}
    <StatusBanner tone="error" message={error}>
      <button type="button" data-testid="room-camera-retry" onclick={onretry}>
        {copy.roomCameraRetry}
      </button>
    </StatusBanner>
  {/if}
</section>

<style>
  .stage {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4);
    background: var(--color-surface-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
  }

  h2 {
    margin: 0;
    font-size: var(--text-lg);
  }

  .placeholder {
    display: grid;
    gap: var(--space-4);
    justify-items: start;
    padding: var(--space-6);
    background: var(--color-surface);
    border: 1px dashed var(--color-line);
    border-radius: var(--radius-md);
  }

  .placeholder p {
    margin: 0;
    color: var(--color-ink-muted);
  }

  .requesting {
    margin: 0;
    padding: var(--space-6);
    background: var(--color-surface);
    border-radius: var(--radius-md);
    color: var(--color-ink-muted);
  }

  .video-frame {
    position: relative;
    overflow: hidden;
    aspect-ratio: 4 / 3;
    background: #000;
    border-radius: var(--radius-md);
  }

  video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform-origin: center;
  }

  .ready {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-success);
  }

  .primary {
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: var(--color-accent-ink);
    font-weight: 600;
    cursor: pointer;
  }

  .primary:hover {
    filter: brightness(1.08);
  }
</style>
