import type { Locator } from '@playwright/test';

export interface PixelDiff {
  width: number;
  height: number;
  differing: number;
  maxChannelDelta: number;
  pngBytes: number;
}

export interface CanvasSignature {
  hash: number;
  red: number;
  green: number;
  blue: number;
}

export async function compareCanvasToPng(canvas: Locator): Promise<PixelDiff> {
  return canvas.evaluate(async (element) => {
    const source = element as HTMLCanvasElement;
    const context = source.getContext('2d');
    if (!context) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }

    const before = context.getImageData(0, 0, source.width, source.height).data;
    const blob = await new Promise<Blob | null>((resolve) => {
      source.toBlob(resolve, 'image/png');
    });
    if (!blob) {
      throw new Error('PNG tidak dapat dibuat dari kanvas.');
    }

    const bitmap = await createImageBitmap(blob);
    const decoded = document.createElement('canvas');
    decoded.width = source.width;
    decoded.height = source.height;
    const decodedContext = decoded.getContext('2d');
    if (!decodedContext) {
      throw new Error('Konteks Canvas 2D untuk hasil dekode tidak tersedia.');
    }
    decodedContext.drawImage(bitmap, 0, 0);
    const after = decodedContext.getImageData(0, 0, source.width, source.height).data;

    let differing = 0;
    let maxChannelDelta = 0;
    for (let offset = 0; offset < before.length; offset += 4) {
      let delta = 0;
      for (let channel = 0; channel < 4; channel += 1) {
        delta = Math.max(
          delta,
          Math.abs((before[offset + channel] ?? 0) - (after[offset + channel] ?? 0))
        );
      }
      if (delta > 0) {
        differing += 1;
        maxChannelDelta = Math.max(maxChannelDelta, delta);
      }
    }

    return {
      width: source.width,
      height: source.height,
      differing,
      maxChannelDelta,
      pngBytes: blob.size
    };
  });
}

export async function readCanvasPixel(
  canvas: Locator,
  x: number,
  y: number
): Promise<number[]> {
  return canvas.evaluate(
    (element, point) => {
      const source = element as HTMLCanvasElement;
      const context = source.getContext('2d');
      if (!context) {
        throw new Error('Konteks Canvas 2D tidak tersedia.');
      }
      return Array.from(context.getImageData(point.x, point.y, 1, 1).data);
    },
    { x, y }
  );
}

export async function canvasSignature(canvas: Locator): Promise<CanvasSignature> {
  return canvas.evaluate((element) => {
    const source = element as HTMLCanvasElement;
    const context = source.getContext('2d');
    if (!context) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }
    const data = context.getImageData(0, 0, source.width, source.height).data;

    let hash = 2166136261;
    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;
    for (let offset = 0; offset < data.length; offset += 64) {
      hash ^= data[offset] ?? 0;
      hash = Math.imul(hash, 16777619);
      hash ^= data[offset + 1] ?? 0;
      hash = Math.imul(hash, 16777619);
      hash ^= data[offset + 2] ?? 0;
      hash = Math.imul(hash, 16777619);
      red += data[offset] ?? 0;
      green += data[offset + 1] ?? 0;
      blue += data[offset + 2] ?? 0;
      count += 1;
    }

    return {
      hash: hash >>> 0,
      red: Math.round(red / count),
      green: Math.round(green / count),
      blue: Math.round(blue / count)
    };
  });
}
