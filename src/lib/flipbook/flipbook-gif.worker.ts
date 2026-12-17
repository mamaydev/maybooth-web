import { GIFEncoder, applyPalette, quantize } from 'gifenc';

import type {
  FlipbookGifWorkerRequest,
  FlipbookGifWorkerResponse
} from './flipbook-gif-protocol';

interface WorkerScope {
  onmessage: ((event: MessageEvent<FlipbookGifWorkerRequest>) => void) | null;
  postMessage(message: FlipbookGifWorkerResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

let encoder: ReturnType<typeof GIFEncoder> | null = null;
let width = 0;
let height = 0;
let delay = 0;
let totalFrames = 0;
let written = 0;

scope.onmessage = (event) => {
  const data = event.data;
  try {
    if (data.type === 'start') {
      encoder = GIFEncoder();
      width = data.width;
      height = data.height;
      delay = data.delay;
      totalFrames = data.totalFrames;
      written = 0;
      scope.postMessage({ type: 'ready' });
      return;
    }
    if (!encoder) {
      throw new Error('Encoder GIF belum siap.');
    }
    if (data.type === 'frame') {
      const rgba = new Uint8ClampedArray(data.buffer);
      const palette = quantize(rgba, 256, { format: 'rgb444' });
      const indexed = applyPalette(rgba, palette, 'rgb444');
      encoder.writeFrame(indexed, width, height, {
        palette,
        delay,
        ...(data.index === 0 ? { repeat: 0 } : {})
      });
      written += 1;
      scope.postMessage({ type: 'progress', value: written / totalFrames });
      scope.postMessage({ type: 'frame-done', index: data.index });
      if (written === totalFrames) {
        encoder.finish();
        const bytes = encoder.bytes();
        const out = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        scope.postMessage({ type: 'done', bytes: out }, [out]);
        encoder = null;
      }
    }
  } catch (error) {
    scope.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error)
    });
  }
};
