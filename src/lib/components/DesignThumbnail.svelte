<script lang="ts">
  import { drawStrip } from '../renderer/draw-strip';
  import type { StripDesign } from '../renderer/strip-spec';

  interface Props {
    design: StripDesign;
  }

  let { design }: Props = $props();
  let canvasEl: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const target = canvasEl;
    if (!target) {
      return;
    }
    drawStrip(target, {
      design,
      photoCount: 4,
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
