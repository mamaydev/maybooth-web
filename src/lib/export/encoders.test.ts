import { describe, expect, it } from 'vitest';

import type { StripRenderSource } from '../renderer/strip-source';
import { createAbortError, isAbortError } from './abort';
import { encodeGif } from './gif';
import { canvasToPngBlob, encodePng } from './png';
import { encodeVideo, supportedVideoMime } from './video';

const dummySource = {} as StripRenderSource;

describe('pembatalan ekspor', () => {
  it('mengenali DOMException AbortError', () => {
    const error = createAbortError();
    expect(error.name).toBe('AbortError');
    expect(isAbortError(error)).toBe(true);
    expect(isAbortError(new Error('lain'))).toBe(false);
    expect(isAbortError(null)).toBe(false);
    expect(isAbortError({ name: 'AbortError' })).toBe(true);
  });

  it('menolak PNG yang sinyalnya sudah dibatalkan sebelum render', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      encodePng(dummySource, { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('canvasToPngBlob menolak saat sinyal dibatalkan dan mengabaikan callback', async () => {
    const controller = new AbortController();
    let callback: BlobCallback | undefined;
    const fakeCanvas = {
      toBlob(next: BlobCallback) {
        callback = next;
      }
    } as unknown as HTMLCanvasElement;

    const promise = canvasToPngBlob(fakeCanvas, { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(callback).toBeTypeOf('function');
    callback?.(new Blob(['terlambat'], { type: 'image/png' }));
  });

  it('canvasToPngBlob menolak bila toBlob mengembalikan null', async () => {
    const fakeCanvas = {
      toBlob(next: BlobCallback) {
        next(null);
      }
    } as unknown as HTMLCanvasElement;

    await expect(canvasToPngBlob(fakeCanvas)).rejects.toThrow(/PNG tidak dapat dibuat/);
  });

  it('canvasToPngBlob menerima Blob dari toBlob', async () => {
    const expected = new Blob(['png'], { type: 'image/png' });
    const fakeCanvas = {
      toBlob(next: BlobCallback) {
        next(expected);
      }
    } as unknown as HTMLCanvasElement;

    await expect(canvasToPngBlob(fakeCanvas)).resolves.toBe(expected);
  });

  it('menolak GIF bila sinyal sudah dibatalkan', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      encodeGif(dummySource, { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('menolak GIF bila Worker tidak tersedia', async () => {
    expect(typeof Worker).toBe('undefined');
    await expect(encodeGif(dummySource)).rejects.toThrow(/Worker tidak tersedia/);
  });

  it('menolak video bila sinyal sudah dibatalkan', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      encodeVideo(dummySource, { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('tidak melaporkan video didukung tanpa MediaRecorder', async () => {
    expect(typeof MediaRecorder).toBe('undefined');
    expect(supportedVideoMime()).toBeNull();
    await expect(encodeVideo(dummySource)).rejects.toThrow(
      /tidak mendukung pembuatan video/
    );
  });
});
