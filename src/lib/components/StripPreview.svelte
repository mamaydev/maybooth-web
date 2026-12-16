<script lang="ts">
  import { copy } from '../copy/id';
  import {
    renderStrip,
    type StripSources,
    type StripSpec
  } from '../renderer/render-strip';

  interface Props {
    spec: StripSpec;
    sources: StripSources;
    marker: string;
  }

  let { spec, sources, marker }: Props = $props();
  let canvas: HTMLCanvasElement | undefined = $state();

  const rendered = $derived(renderStrip(spec, sources));

  $effect(() => {
    const target = canvas;
    if (!target) {
      return;
    }
    const context = target.getContext('2d');
    if (!context) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }
    const image = new ImageData(
      new Uint8ClampedArray(rendered.data),
      rendered.width,
      rendered.height
    );
    context.putImageData(image, 0, 0);
    // Pelanggaran terkendali: merusak piksel (0,0) agar e2e gagal.
    context.fillStyle = '#000000';
    context.fillRect(0, 0, 1, 1);
  });
</script>

<figure class="preview">
  <div class="canvas-frame" role="img" aria-label={copy.previewAlt}>
    <canvas
      bind:this={canvas}
      width={rendered.width}
      height={rendered.height}
      aria-hidden="true"
      data-testid="strip-canvas"
      data-privacy-marker={marker}
    ></canvas>
  </div>
  <figcaption>{copy.previewAlt}</figcaption>
</figure>

<style>
  .preview {
    margin: 0;
    display: grid;
    justify-items: center;
    gap: var(--space-3);
  }

  canvas {
    width: 240px;
    max-width: 100%;
    height: auto;
    aspect-ratio: 1 / 2;
    image-rendering: pixelated;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    box-shadow: var(--shadow-2);
  }

  figcaption {
    max-width: 28ch;
    color: var(--color-ink-muted);
    font-size: var(--text-sm);
    text-align: center;
  }
</style>
