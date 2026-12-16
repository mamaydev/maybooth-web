/**
 * Pipeline look Sprint 3: normalisasi foto, komposit latar, dan filter.
 *
 * Semua fungsi bekerja pada kanvas 600 × 800 (resolusi kerja P-02). Renderer
 * strip tetap sinkron dan tidak mengetahui asal pemrosesan.
 */

import type { BackdropSpec, FilterSpec } from './looks';

export const SOURCE_WIDTH = 600;
export const SOURCE_HEIGHT = 800;

export interface MaskData {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface ProcessPhotoOptions {
  filter: FilterSpec;
  backdrop?: BackdropSpec;
  mask?: MaskData;
}

export interface ProcessedPhoto {
  canvas: HTMLCanvasElement;
  filterMs: number;
  backdropApplied: boolean;
}

export class EmptyMaskError extends Error {
  constructor() {
    super('Mask latar kosong.');
    this.name = 'EmptyMaskError';
  }
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Konteks Canvas 2D tidak tersedia.');
  }
  return context;
}

function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  const candidate = source as {
    naturalWidth?: number;
    naturalHeight?: number;
    videoWidth?: number;
    videoHeight?: number;
    width?: number;
    height?: number;
  };
  return {
    width: candidate.naturalWidth ?? candidate.videoWidth ?? candidate.width ?? 0,
    height: candidate.naturalHeight ?? candidate.videoHeight ?? candidate.height ?? 0
  };
}

/** Memotong foto ke rasio 3:4 dengan cover-crop pada resolusi kerja. */
export function normalizePhoto(source: CanvasImageSource): HTMLCanvasElement {
  const size = sourceSize(source);
  if (size.width <= 0 || size.height <= 0) {
    throw new Error('Ukuran foto tidak valid.');
  }

  const canvas = createCanvas(SOURCE_WIDTH, SOURCE_HEIGHT);
  const context = context2d(canvas);
  const scale = Math.max(SOURCE_WIDTH / size.width, SOURCE_HEIGHT / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    source,
    (SOURCE_WIDTH - width) / 2,
    (SOURCE_HEIGHT - height) / 2,
    width,
    height
  );
  return canvas;
}

function gradientPoints(
  width: number,
  height: number,
  angle: number
): [number, number, number, number] {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const length = Math.abs(width * dx) + Math.abs(height * dy);
  const centerX = width / 2;
  const centerY = height / 2;
  return [
    centerX - (dx * length) / 2,
    centerY - (dy * length) / 2,
    centerX + (dx * length) / 2,
    centerY + (dy * length) / 2
  ];
}

function drawWood(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colors: readonly [string, string],
  scale: number
): void {
  context.fillStyle = colors[0];
  context.fillRect(0, 0, width, height);

  context.strokeStyle = colors[1];
  const step = Math.max(8, scale);
  for (let y = step / 2; y < height; y += step) {
    context.globalAlpha = 0.22 + 0.08 * Math.abs(Math.sin(y / step));
    context.lineWidth = 1 + (Math.floor(y / step) % 3);
    context.beginPath();
    for (let x = 0; x <= width; x += 12) {
      const wave = Math.sin(x / (step * 1.7) + y / step) * (step / 10);
      if (x === 0) {
        context.moveTo(x, y + wave);
      } else {
        context.lineTo(x, y + wave);
      }
    }
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawLinen(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colors: readonly [string, string],
  scale: number
): void {
  context.fillStyle = colors[0];
  context.fillRect(0, 0, width, height);

  context.strokeStyle = colors[1];
  context.lineWidth = 1;
  const step = Math.max(4, scale);
  for (let x = 0; x <= width; x += step) {
    context.globalAlpha = x % (step * 2) === 0 ? 0.28 : 0.14;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = 0; y <= height; y += step) {
    context.globalAlpha = y % (step * 2) === 0 ? 0.28 : 0.14;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawBrick(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colors: readonly [string, string],
  scale: number
): void {
  context.fillStyle = colors[0];
  context.fillRect(0, 0, width, height);

  const brickHeight = Math.max(8, scale);
  const brickWidth = Math.max(16, scale * 2);
  const gap = Math.max(2, Math.round(scale / 12));
  context.fillStyle = colors[1];

  for (let row = 0; row * brickHeight < height; row += 1) {
    const offset = row % 2 === 0 ? 0 : -brickWidth / 2;
    for (let x = offset; x < width; x += brickWidth) {
      context.fillRect(
        x + gap,
        row * brickHeight + gap,
        brickWidth - gap * 2,
        brickHeight - gap * 2
      );
    }
  }
}

/** Menggambar latar prosedural ke kanvas 600 × 800. */
export function drawBackdrop(
  context: CanvasRenderingContext2D,
  backdrop: BackdropSpec,
  width = SOURCE_WIDTH,
  height = SOURCE_HEIGHT
): void {
  if (backdrop.kind === 'gradient') {
    const [x1, y1, x2, y2] = gradientPoints(width, height, backdrop.angle ?? 90);
    const gradient = context.createLinearGradient(x1, y1, x2, y2);
    gradient.addColorStop(0, backdrop.colors[0]);
    gradient.addColorStop(1, backdrop.colors[1]);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    return;
  }

  const scale = backdrop.scale ?? 32;
  if (backdrop.pattern === 'wood') {
    drawWood(context, width, height, backdrop.colors, scale);
  } else if (backdrop.pattern === 'linen') {
    drawLinen(context, width, height, backdrop.colors, scale);
  } else {
    drawBrick(context, width, height, backdrop.colors, scale);
  }
}

export function renderBackdrop(backdrop: BackdropSpec): HTMLCanvasElement {
  const canvas = createCanvas(SOURCE_WIDTH, SOURCE_HEIGHT);
  drawBackdrop(context2d(canvas), backdrop);
  return canvas;
}

function maskToCanvas(mask: MaskData): HTMLCanvasElement {
  const canvas = createCanvas(mask.width, mask.height);
  const context = context2d(canvas);
  const pixels = context.createImageData(mask.width, mask.height);
  for (let index = 0; index < mask.data.length; index += 1) {
    const offset = index * 4;
    const person = mask.data[index] === 0;
    pixels.data[offset] = 255;
    pixels.data[offset + 1] = 255;
    pixels.data[offset + 2] = 255;
    pixels.data[offset + 3] = person ? 255 : 0;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export function countPersonPixels(mask: MaskData): number {
  let count = 0;
  for (let index = 0; index < mask.data.length; index += 1) {
    if (mask.data[index] === 0) {
      count += 1;
    }
  }
  return count;
}

/**
 * Mengomposit latar + orang memakai mask. Nilai mask 0 = orang, 255 = latar
 * (polaritas MediaPipe selfie segmenter yang diverifikasi pada spike).
 */
export function composeBackdrop(
  source: HTMLCanvasElement,
  backdrop: BackdropSpec,
  mask: MaskData
): HTMLCanvasElement {
  if (countPersonPixels(mask) === 0) {
    throw new EmptyMaskError();
  }

  const output = createCanvas(SOURCE_WIDTH, SOURCE_HEIGHT);
  const outputContext = context2d(output);
  drawBackdrop(outputContext, backdrop);

  const person = createCanvas(SOURCE_WIDTH, SOURCE_HEIGHT);
  const personContext = context2d(person);
  personContext.drawImage(source, 0, 0, SOURCE_WIDTH, SOURCE_HEIGHT);
  personContext.globalCompositeOperation = 'destination-in';
  personContext.drawImage(
    maskToCanvas(mask),
    0,
    0,
    SOURCE_WIDTH,
    SOURCE_HEIGHT
  );

  outputContext.drawImage(person, 0, 0);
  return output;
}

function clampChannel(value: number): number {
  return Math.min(255, Math.max(0, value));
}

/** Menerapkan matriks warna 4 × 5 dan mengukur durasi filter. */
export function applyFilter(
  source: HTMLCanvasElement,
  filter: FilterSpec
): { canvas: HTMLCanvasElement; durationMs: number } {
  if (filter.id === 'asli') {
    return { canvas: source, durationMs: 0 };
  }

  const output = createCanvas(source.width, source.height);
  const sourceContext = context2d(source);
  const outputContext = context2d(output);

  const started = performance.now();
  const pixels = sourceContext.getImageData(0, 0, source.width, source.height);
  const data = pixels.data;
  const matrix = filter.matrix;

  for (let offset = 0; offset < data.length; offset += 4) {
    const red = data[offset] ?? 0;
    const green = data[offset + 1] ?? 0;
    const blue = data[offset + 2] ?? 0;
    const alpha = data[offset + 3] ?? 255;

    data[offset] = clampChannel(
      (matrix[0] ?? 0) * red +
        (matrix[1] ?? 0) * green +
        (matrix[2] ?? 0) * blue +
        (matrix[3] ?? 0) * alpha +
        (matrix[4] ?? 0)
    );
    data[offset + 1] = clampChannel(
      (matrix[5] ?? 0) * red +
        (matrix[6] ?? 0) * green +
        (matrix[7] ?? 0) * blue +
        (matrix[8] ?? 0) * alpha +
        (matrix[9] ?? 0)
    );
    data[offset + 2] = clampChannel(
      (matrix[10] ?? 0) * red +
        (matrix[11] ?? 0) * green +
        (matrix[12] ?? 0) * blue +
        (matrix[13] ?? 0) * alpha +
        (matrix[14] ?? 0)
    );
    data[offset + 3] = clampChannel(
      (matrix[15] ?? 0) * red +
        (matrix[16] ?? 0) * green +
        (matrix[17] ?? 0) * blue +
        (matrix[18] ?? 1) * alpha +
        (matrix[19] ?? 0)
    );
  }

  outputContext.putImageData(pixels, 0, 0);
  outputContext.getImageData(0, 0, 1, 1);
  return { canvas: output, durationMs: performance.now() - started };
}

/**
 * Memproses satu foto: normalisasi → komposit latar (bila mask ada) → filter.
 * Melempar EmptyMaskError bila mask tidak berisi orang agar pemanggil dapat
 * memakai foto asli dan menonaktifkan latar.
 */
export function processPhoto(
  source: CanvasImageSource,
  options: ProcessPhotoOptions
): ProcessedPhoto {
  const normalized = normalizePhoto(source);
  const backdropApplied = Boolean(options.backdrop && options.mask);
  const composited =
    options.backdrop && options.mask
      ? composeBackdrop(normalized, options.backdrop, options.mask)
      : normalized;
  const filtered = applyFilter(composited, options.filter);

  return {
    canvas: filtered.canvas,
    filterMs: filtered.durationMs,
    backdropApplied
  };
}
