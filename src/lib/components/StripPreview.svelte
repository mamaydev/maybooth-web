<script lang="ts">
  import { drawStrip } from '../renderer/draw-strip';
  import type { BackdropSpec, FilterSpec, PaperSpec } from '../renderer/looks';
  import {
    countPersonPixels,
    processPhoto,
    type MaskData
  } from '../renderer/photo-pipeline';
  import { segmentPhoto } from '../renderer/segmenter';
  import type { PhotoCount, StripDesign, StripPhoto } from '../renderer/strip-spec';
  import type { StripPreviewState } from '../renderer/strip-source';
  import { copy } from '../copy/id';

  interface Props {
    design: StripDesign;
    photoCount: PhotoCount;
    photos: readonly StripPhoto[];
    marker: string;
    label: string;
    paper: PaperSpec | null;
    filter: FilterSpec;
    backdrop: BackdropSpec | null;
    onstate?: (state: StripPreviewState) => void;
  }

  let {
    design,
    photoCount,
    photos,
    marker,
    label,
    paper,
    filter,
    backdrop,
    onstate
  }: Props = $props();

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let processed = $state<Readonly<Record<string, HTMLCanvasElement>>>({});
  let ready = $state(false);
  let filterMs = $state(0);
  let backdropStatus = $state<'off' | 'loading' | 'ready' | 'failed'>('off');
  let retryNonce = $state(0);
  let renderSeq = 0;

  // Cache non-reaktif: perubahan isi tidak boleh memicu render Svelte.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const imageCache = new Map<string, HTMLImageElement>();
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const maskCache = new Map<string, MaskData>();

  const urlKey = $derived(photos.map((photo) => photo.url).join('\n'));

  async function loadImages(
    urls: readonly string[]
  ): Promise<Record<string, HTMLImageElement>> {
    const results = await Promise.allSettled(
      urls.map(async (url) => {
        const cached = imageCache.get(url);
        if (cached) {
          return [url, cached] as const;
        }
        const image = new Image();
        image.src = url;
        await image.decode();
        imageCache.set(url, image);
        return [url, image] as const;
      })
    );

    const loaded: Record<string, HTMLImageElement> = {};
    for (const result of results) {
      if (result.status === 'fulfilled') {
        loaded[result.value[0]] = result.value[1];
      }
    }
    return loaded;
  }

  interface ProcessResult {
    canvases: Record<string, HTMLCanvasElement>;
    maxFilterMs: number;
    failed: boolean;
  }

  async function processAll(
    loaded: Record<string, HTMLImageElement>,
    currentFilter: FilterSpec,
    currentBackdrop: BackdropSpec | null,
    attempt: number
  ): Promise<ProcessResult> {
    const urls = Object.keys(loaded);
    const masks: Record<string, MaskData> = {};
    let failed = false;

    if (currentBackdrop) {
      for (const url of urls) {
        const key = `${url}#${attempt}`;
        let mask = maskCache.get(key);
        if (!mask) {
          try {
            mask = await segmentPhoto(loaded[url] as HTMLImageElement);
            maskCache.set(key, mask);
          } catch {
            failed = true;
            break;
          }
        }
        if (countPersonPixels(mask) === 0) {
          failed = true;
          break;
        }
        masks[url] = mask;
      }
    }

    const canvases: Record<string, HTMLCanvasElement> = {};
    let maxFilterMs = 0;
    for (const url of urls) {
      const image = loaded[url] as HTMLImageElement;
      const result = processPhoto(image, {
        filter: currentFilter,
        backdrop: failed ? undefined : currentBackdrop ?? undefined,
        mask: failed ? undefined : masks[url]
      });
      canvases[url] = result.canvas;
      maxFilterMs = Math.max(maxFilterMs, result.filterMs);
    }

    return { canvases, maxFilterMs, failed };
  }

  $effect(() => {
    const urls = urlKey === '' ? [] : urlKey.split('\n');
    const currentFilter = filter;
    const currentBackdrop = backdrop;
    const attempt = retryNonce;
    let cancelled = false;

    ready = false;
    if (urls.length === 0) {
      processed = {};
      ready = true;
      return;
    }

    backdropStatus = currentBackdrop ? 'loading' : 'off';

    void (async () => {
      try {
        const loaded = await loadImages(urls);
        if (cancelled) {
          return;
        }
        const result = await processAll(
          loaded,
          currentFilter,
          currentBackdrop,
          attempt
        );
        if (cancelled) {
          return;
        }
        processed = result.canvases;
        filterMs = result.maxFilterMs;
        backdropStatus = currentBackdrop
          ? result.failed
            ? 'failed'
            : 'ready'
          : 'off';
        ready = true;
      } catch {
        if (cancelled) {
          return;
        }
        processed = {};
        backdropStatus = currentBackdrop ? 'failed' : 'off';
        ready = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    if (!onstate) {
      return;
    }
    if (!ready || photos.length === 0) {
      onstate({ ready, source: null });
      return;
    }
    onstate({
      ready: true,
      source: {
        design,
        photoCount,
        photos: photos.map((photo) => ({
          ...photo,
          transform: { ...photo.transform }
        })),
        images: processed,
        paperColor: paper?.color
      }
    });
  });

  $effect(() => {
    const target = canvasEl;
    if (!target) {
      return;
    }
    target.dataset.imagesReady = ready ? 'true' : 'false';
    if (!ready) {
      return;
    }

    const duration = drawStrip(target, {
      design,
      photoCount,
      photos,
      images: processed,
      paperColor: paper?.color
    });
    target.dataset.renderMs = duration.toFixed(2);
    target.dataset.filterMs = filterMs.toFixed(2);
    target.dataset.backdropStatus = backdropStatus;
    target.dataset.backdropId = backdrop?.id ?? 'off';
    target.dataset.imagesReady = 'true';
    renderSeq += 1;
    target.dataset.renderSeq = String(renderSeq);
  });

  function retryBackdrop(): void {
    maskCache.clear();
    retryNonce += 1;
  }
</script>

<figure class="preview">
  <div class="canvas-frame" role="img" aria-label={label}>
    <canvas
      bind:this={canvasEl}
      aria-hidden="true"
      data-testid="strip-preview-canvas"
      data-privacy-marker={marker}
      data-design-id={design.id}
      data-photo-count={photoCount}
      data-backdrop-status={backdropStatus}
      data-backdrop-id={backdrop?.id ?? 'off'}
    ></canvas>
  </div>

  {#if backdrop && backdropStatus === 'loading'}
    <p class="look-note" role="status">{copy.stripBackdropLoading}</p>
  {/if}

  {#if backdrop && backdropStatus === 'failed'}
    <div class="look-error" role="status">
      <p>{copy.stripBackdropFailed}</p>
      <button type="button" onclick={retryBackdrop}>{copy.stripBackdropRetry}</button>
    </div>
  {/if}

  <figcaption>{design.name} · {photoCount} foto</figcaption>
</figure>

<style>
  .preview {
    margin: 0;
    display: grid;
    justify-items: center;
    gap: var(--space-3);
  }

  .canvas-frame {
    width: min(100%, 300px);
  }

  canvas {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 1 / 3;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    box-shadow: var(--shadow-2);
  }

  figcaption {
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
    text-align: center;
  }

  .look-note {
    margin: 0;
    color: var(--color-ink-muted);
    font-size: var(--text-xs);
    text-align: center;
  }

  .look-error {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    max-width: 34ch;
    padding: var(--space-2) var(--space-3);
    color: var(--color-ink);
    background: var(--color-surface-muted);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    text-align: center;
  }

  .look-error p {
    margin: 0;
    font-size: var(--text-xs);
  }

  .look-error button {
    min-height: 44px;
    padding: var(--space-1) var(--space-3);
    color: var(--color-accent);
    background: var(--color-surface);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    font-size: var(--text-sm);
    cursor: pointer;
  }
</style>
