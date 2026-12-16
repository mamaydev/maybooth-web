<script lang="ts">
  import { drawStrip } from '../renderer/draw-strip';
  import type { PhotoCount, StripDesign } from '../renderer/strip-spec';

  interface Props {
    design: StripDesign;
    photoCount?: PhotoCount;
  }

  let { design, photoCount = 4 }: Props = $props();
  let canvasEl: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const target = canvasEl;
    if (!target) {
      return;
    }
    const count: PhotoCount =
      photoCount === 2 || photoCount === 3 || photoCount === 4
        ? photoCount
        : 4;
    drawStrip(target, {
      design,
      photoCount: count,
      photos: [],
      images: {},
      scale: 120 / 900
    });
  });
</script>

<canvas
  bind:this={canvasEl}
  class="thumb"
  aria-hidden="true"
  data-testid={`design-thumb-${design.id}`}
></canvas>

<style>
  .thumb {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 1 / 3;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-sm);
    background: var(--color-surface-muted);
  }
</style>
