<script lang="ts">
  import { drawStrip } from '../renderer/draw-strip';
  import type { PhotoCount, StripDesign, StripPhoto } from '../renderer/strip-spec';

  interface Props {
    design: StripDesign;
    photoCount: PhotoCount;
    photos: readonly StripPhoto[];
    marker: string;
    label: string;
  }

  let { design, photoCount, photos, marker, label }: Props = $props();

  let canvasEl: HTMLCanvasElement | undefined = $state();
  let images = $state<Readonly<Record<string, HTMLImageElement>>>({});
  let ready = $state(false);
  let renderSeq = 0;
  const urlKey = $derived(photos.map((photo) => photo.url).join('\n'));

  $effect(() => {
    const urls = urlKey === '' ? [] : urlKey.split('\n');
    let cancelled = false;
    images = {};
    ready = urls.length === 0;

    if (urls.length === 0) {
      return;
    }

    void Promise.allSettled(
      urls.map(async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return [url, image] as const;
      })
    ).then((results) => {
      if (cancelled) {
        return;
      }
      const loaded: Record<string, HTMLImageElement> = {};
      for (const result of results) {
        if (result.status === 'fulfilled') {
          loaded[result.value[0]] = result.value[1];
        }
      }
      images = loaded;
      ready = true;
    });

    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const target = canvasEl;
    if (!target || !ready) {
      return;
    }
    const duration = drawStrip(target, {
      design,
      photoCount,
      photos,
      images
    });
    target.dataset.renderMs = duration.toFixed(2);
    target.dataset.imagesReady = 'true';
    renderSeq += 1;
    target.dataset.renderSeq = String(renderSeq);
  });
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
    ></canvas>
  </div>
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
</style>
