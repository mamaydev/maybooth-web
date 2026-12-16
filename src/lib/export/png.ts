import type { StripRenderSource } from '../renderer/strip-source';
import { createAbortError } from './abort';
import { renderStrip } from './render';

export interface EncodePngOptions {
  signal?: AbortSignal;
}

export function canvasToPngBlob(
  canvas: HTMLCanvasElement,
  options: EncodePngOptions = {}
): Promise<Blob> {
  const { signal } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    let settled = false;
    const onAbort = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      canvas.toBlob((blob) => {
        signal?.removeEventListener('abort', onAbort);
        if (settled) {
          return;
        }
        settled = true;
        if (signal?.aborted) {
          reject(createAbortError());
          return;
        }
        if (!blob) {
          reject(new Error('PNG tidak dapat dibuat.'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    } catch (error) {
      signal?.removeEventListener('abort', onAbort);
      if (!settled) {
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
  });
}

export async function encodePng(
  source: StripRenderSource,
  options: EncodePngOptions = {}
): Promise<Blob> {
  if (options.signal?.aborted) {
    throw createAbortError();
  }
  const canvas = renderStrip(source);
  return canvasToPngBlob(canvas, options);
}
