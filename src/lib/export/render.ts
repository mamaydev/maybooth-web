import { drawStrip } from '../renderer/draw-strip';
import type { StripRenderSource } from '../renderer/strip-source';
import { STRIP_HEIGHT, STRIP_WIDTH } from './spec';

export function createExportCanvas(
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Merender strip kanonik 900 × 2700 dari sumber yang sama dengan pratinjau. */
export function renderStrip(source: StripRenderSource): HTMLCanvasElement {
  const canvas = createExportCanvas(STRIP_WIDTH, STRIP_HEIGHT);
  drawStrip(canvas, {
    design: source.design,
    photoCount: source.photoCount,
    photos: source.photos,
    images: source.images,
    paperColor: source.paperColor,
    scale: 1
  });
  return canvas;
}

/** Merender satu frame reveal kumulatif pada `scale` dari kanvas kanonik. */
export function renderRevealFrame(
  source: StripRenderSource,
  visibleCount: number,
  scale: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  drawStrip(canvas, {
    design: source.design,
    photoCount: source.photoCount,
    photos: source.photos.slice(0, Math.max(0, visibleCount)),
    images: source.images,
    paperColor: source.paperColor,
    scale
  });
  return canvas;
}
