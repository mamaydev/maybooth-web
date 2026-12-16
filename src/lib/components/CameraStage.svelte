<script lang="ts">
  import { onDestroy } from 'svelte';

  import { copy } from '../copy/id';
  import Countdown from './Countdown.svelte';
  import StatusBanner from './StatusBanner.svelte';

  export type CameraState = 'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable';

  interface Props {
    cameraState: CameraState;
    stream?: MediaStream;
    error: string;
    mirror: boolean;
    countdown: number | null;
    current: number;
    total: number;
    onactivate: () => void;
    onretry: () => void;
    onupload: () => void;
    oncancel: () => void;
    onvideo: (element: HTMLVideoElement | undefined) => void;
  }

  let {
    cameraState,
    stream,
    error,
    mirror,
    countdown,
    current,
    total,
    onactivate,
    onretry,
    onupload,
    oncancel,
    onvideo
  }: Props = $props();

  let videoEl: HTMLVideoElement | undefined = $state();

  $effect(() => {
    onvideo(videoEl);
  });

  $effect(() => {
    if (!videoEl) {
      return;
    }
    videoEl.srcObject = stream ?? null;
    if (stream) {
      void videoEl.play().catch(() => {
        // Autoplay dapat diblokir; pengguna tetap dapat memakai tombol capture.
      });
    }
  });

  onDestroy(() => onvideo(undefined));
</script>

<section class="stage" aria-labelledby="camera-heading">
  <h2 id="camera-heading">{copy.cameraStageTitle}</h2>

  {#if cameraState === 'idle'}
    <div class="placeholder">
      <p>{copy.cameraExplain}</p>
      <button type="button" class="primary" onclick={onactivate}>
        {copy.cameraActivate}
      </button>
    </div>
  {:else if cameraState === 'requesting'}
    <p class="requesting" role="status">{copy.cameraRequesting}</p>
  {:else if cameraState === 'ready'}
    <div class="video-frame">
      <video
        bind:this={videoEl}
        autoplay
        playsinline
        muted
        aria-label={copy.cameraVideoLabel}
        style:transform={mirror ? 'scaleX(-1)' : 'none'}
      ></video>
      {#if countdown !== null}
        <Countdown value={countdown} {current} {total} {oncancel} />
      {/if}
    </div>
    <p class="ready" role="status">{copy.cameraReady}</p>
  {:else}
    <StatusBanner tone="error" message={error}>
      <button type="button" onclick={onretry}>{copy.cameraRetry}</button>
      <button type="button" onclick={onupload}>{copy.cameraUploadInstead}</button>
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
