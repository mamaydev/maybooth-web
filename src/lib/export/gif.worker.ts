import { GIFEncoder, applyPalette, quantize } from 'gifenc';

import type { GifWorkerRequest, GifWorkerResponse } from './gif-protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent<GifWorkerRequest>) => void) | null;
  postMessage(message: GifWorkerResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { frames, width, height, delay } = event.data;
  try {
    const gif = GIFEncoder();
    for (let index = 0; index < frames.length; index += 1) {
      const rgba = new Uint8ClampedArray(frames[index] as ArrayBuffer);
      const palette = quantize(rgba, 256, { format: 'rgb444' });
      const indexed = applyPalette(rgba, palette, 'rgb444');
      gif.writeFrame(indexed, width, height, {
        palette,
        delay,
        ...(index === 0 ? { repeat: 0 } : {})
      });
      scope.postMessage({ type: 'progress', value: (index + 1) / frames.length });
    }
    gif.finish();
    const bytes = gif.bytes();
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    scope.postMessage({ type: 'done', bytes: buffer }, [buffer]);
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error)
    });
  }
};
