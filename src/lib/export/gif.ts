import type { StripRenderSource } from '../renderer/strip-source';
import { createAbortError } from './abort';
import type { GifWorkerRequest, GifWorkerResponse } from './gif-protocol';
import { renderRevealFrame } from './render';
import {
  GIF_DELAY_MS,
  GIF_HEIGHT,
  GIF_WIDTH,
  revealCount,
  STRIP_WIDTH
} from './spec';

export interface EncodeGifOptions {
  signal?: AbortSignal;
  onProgress?: (value: number) => void;
}

export interface GifResult {
  blob: Blob;
  bytes: number;
  frames: number;
  width: number;
  height: number;
  delay: number;
}

interface GifFramePayload {
  width: number;
  height: number;
  frames: ImageData[];
}

function renderGifFrames(source: StripRenderSource): GifFramePayload {
  const scale = GIF_WIDTH / STRIP_WIDTH;
  const frames: ImageData[] = [];
  for (let frameIndex = 0; frameIndex < source.photoCount; frameIndex += 1) {
    const canvas = renderRevealFrame(
      source,
      revealCount(frameIndex, source.photoCount),
      scale
    );
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }
    frames.push(context.getImageData(0, 0, canvas.width, canvas.height));
  }
  return { width: GIF_WIDTH, height: GIF_HEIGHT, frames };
}

export function encodeGif(
  source: StripRenderSource,
  options: EncodeGifOptions = {}
): Promise<GifResult> {
  const { signal, onProgress } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    if (typeof Worker === 'undefined') {
      reject(new Error('Worker tidak tersedia di peramban ini.'));
      return;
    }

    let payload: GifFramePayload;
    try {
      payload = renderGifFrames(source);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    let worker: Worker;
    try {
      worker = new Worker(new URL('./gif.worker.ts', import.meta.url), {
        type: 'module'
      });
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    let settled = false;
    const cleanup = (): void => {
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const settle = (action: () => void): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      action();
    };
    const onAbort = (): void => {
      settle(() => reject(createAbortError()));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<GifWorkerResponse>) => {
      const data = event.data;
      if (data.type === 'progress') {
        if (!settled) {
          onProgress?.(data.value);
        }
        return;
      }
      if (data.type === 'done') {
        const buffer = data.bytes;
        settle(() =>
          resolve({
            blob: new Blob([buffer], { type: 'image/gif' }),
            bytes: buffer.byteLength,
            frames: payload.frames.length,
            width: payload.width,
            height: payload.height,
            delay: GIF_DELAY_MS
          })
        );
        return;
      }
      settle(() => reject(new Error(data.message || 'GIF gagal dibuat.')));
    };
    worker.onerror = (event) => {
      settle(() => reject(new Error(event.message || 'Worker GIF gagal.')));
    };

    const buffers = payload.frames.map((frame) =>
      frame.data.buffer.slice(
        frame.data.byteOffset,
        frame.data.byteOffset + frame.data.byteLength
      ) as ArrayBuffer
    );
    const request: GifWorkerRequest = {
      type: 'encode',
      frames: buffers,
      width: payload.width,
      height: payload.height,
      delay: GIF_DELAY_MS
    };
    worker.postMessage(request, buffers);
  });
}
