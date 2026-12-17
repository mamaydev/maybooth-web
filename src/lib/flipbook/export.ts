import { createAbortError } from '../export/abort';
import {
  baseVideoMime,
  selectVideoMime,
  VIDEO_MIME_CANDIDATES,
  videoExtension,
  type VideoExtension
} from '../export/spec';
import type { FilterSpec } from '../renderer/looks';
import { drawFlipbookFrame } from './compose';
import type {
  FlipbookGifWorkerRequest,
  FlipbookGifWorkerResponse
} from './flipbook-gif-protocol';
import {
  FLIPBOOK_GIF_DELAY_MS,
  FLIPBOOK_GIF_FRAMES,
  FLIPBOOK_GIF_HEIGHT,
  FLIPBOOK_GIF_TOTAL_MS,
  FLIPBOOK_GIF_WIDTH,
  FLIPBOOK_VIDEO_BITRATE,
  FLIPBOOK_VIDEO_DURATION_MS,
  FLIPBOOK_VIDEO_FPS,
  FLIPBOOK_VIDEO_HEIGHT,
  FLIPBOOK_VIDEO_WIDTH,
  type FlipbookCoverSpec,
  type VideoBackgroundSpec
} from './spec';

export interface FlipbookExportSource {
  clip: Blob;
  cover: FlipbookCoverSpec;
  background: VideoBackgroundSpec;
  filter: FilterSpec;
  title: string;
}

export interface FlipbookVideoResult {
  blob: Blob;
  mime: string;
  extension: VideoExtension;
  width: number;
  height: number;
  durationMs: number;
  encodeMs: number;
  fileName: string;
}

export interface FlipbookGifResult {
  blob: Blob;
  mime: string;
  width: number;
  height: number;
  frames: number;
  delayMs: number;
  durationMs: number;
  encodeMs: number;
  fileName: string;
}

export interface FlipbookExportOptions {
  signal?: AbortSignal;
  onProgress?: (value: number) => void;
  durationMs?: number;
}

export function flipbookVideoMime(): string | null {
  if (typeof MediaRecorder === 'undefined') {
    return null;
  }
  if (typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    return null;
  }
  return selectVideoMime((mime) => MediaRecorder.isTypeSupported(mime));
}

export function flipbookFileName(format: 'video' | 'gif', extension = 'mp4'): string {
  return format === 'gif' ? 'maybooth-flipbook.gif' : `maybooth-flipbook.${extension}`;
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Konteks Canvas 2D tidak tersedia.');
  }
  return ctx;
}

function loadVideo(blob: Blob): { video: HTMLVideoElement; url: string } {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  return { video, url };
}

function waitForLoaded(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 2) {
      resolve();
      return;
    }
    const onLoaded = (): void => {
      cleanup();
      resolve();
    };
    const onError = (): void => {
      cleanup();
      reject(new Error('Rekaman tidak dapat dibuka.'));
    };
    const cleanup = (): void => {
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onError);
    video.load();
  });
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    const onSeeked = (): void => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    const maxTime = Number.isFinite(video.duration) && video.duration > 0 ? video.duration - 0.02 : time;
    video.currentTime = Math.max(0, Math.min(time, maxTime));
  });
}

function measureVideoDuration(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const { video, url } = loadVideo(blob);
    let done = false;
    const finish = (value: number | null): void => {
      if (done) {
        return;
      }
      done = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), 1500);
    video.addEventListener('loadedmetadata', () => {
      const d = video.duration;
      finish(Number.isFinite(d) && d > 0 ? d * 1000 : null);
    });
    video.addEventListener('error', () => finish(null));
    video.load();
  });
}

/** Mengekspor komposisi flipbook menjadi video 720 × 1280 (5 dtk) via MediaRecorder. */
export function exportFlipbookVideo(
  source: FlipbookExportSource,
  options: FlipbookExportOptions = {}
): Promise<FlipbookVideoResult> {
  const { signal, onProgress } = options;
  const durationMs = options.durationMs ?? FLIPBOOK_VIDEO_DURATION_MS;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const mime = flipbookVideoMime();
    if (!mime) {
      reject(new Error('Peramban ini tidak mendukung pembuatan video.'));
      return;
    }

    const { video, url } = loadVideo(source.clip);
    const canvas = document.createElement('canvas');
    canvas.width = FLIPBOOK_VIDEO_WIDTH;
    canvas.height = FLIPBOOK_VIDEO_HEIGHT;
    const ctx = context2d(canvas);
    let stream: MediaStream | undefined;
    let recorder: MediaRecorder | undefined;
    let rafId = 0;
    let stopTimer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    let startedAt = 0;

    const cleanup = (): void => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (stopTimer !== undefined) {
        clearTimeout(stopTimer);
        stopTimer = undefined;
      }
      signal?.removeEventListener('abort', onAbort);
      stream?.getTracks().forEach((track) => track.stop());
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };

    const fail = (error: unknown): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.onstop = null;
          recorder.stop();
        } catch {
          // Abaikan.
        }
      }
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    const onAbort = (): void => fail(createAbortError());
    signal?.addEventListener('abort', onAbort, { once: true });

    const drawAt = (timeSec: number): void => {
      drawFlipbookFrame(ctx, {
        cover: source.cover,
        background: source.background,
        filter: source.filter,
        title: source.title,
        timeSec,
        width: FLIPBOOK_VIDEO_WIDTH,
        height: FLIPBOOK_VIDEO_HEIGHT,
        camera: video
      });
    };

    void (async () => {
      try {
        await waitForLoaded(video);
        video.currentTime = 0;
        drawAt(0);
        stream = canvas.captureStream(FLIPBOOK_VIDEO_FPS);
        recorder = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: FLIPBOOK_VIDEO_BITRATE
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) {
            chunks.push(event.data);
          }
        };
        let stoppedAt = 0;
        const stopRecording = (): void => {
          if (settled || !recorder) {
            return;
          }
          stoppedAt = performance.now();
          onProgress?.(1);
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        };
        recorder.onstop = () => {
          if (settled) {
            return;
          }
          settled = true;
          cleanup();
          const encodeMs = stoppedAt - startedAt;
          const blob = new Blob(chunks, { type: baseVideoMime(mime) });
          const extension = videoExtension(mime);
          void measureVideoDuration(blob).then((measured) => {
            resolve({
              blob,
              mime,
              extension,
              width: FLIPBOOK_VIDEO_WIDTH,
              height: FLIPBOOK_VIDEO_HEIGHT,
              durationMs: measured ?? durationMs,
              encodeMs,
              fileName: flipbookFileName('video', extension)
            });
          });
        };
        recorder.onerror = (event) => {
          fail(new Error((event as unknown as { error?: Error }).error?.message ?? 'Ekspor video gagal.'));
        };

        await video.play().catch(() => {
          // Video tetap dapat dilanjutkan dengan frame yang tersedia.
        });
        if (signal?.aborted) {
          fail(createAbortError());
          return;
        }
        recorder.start(250);
        startedAt = performance.now();

        const tick = (): void => {
          if (settled) {
            return;
          }
          const elapsed = performance.now() - startedAt;
          const progress = Math.min(1, Math.max(0, elapsed / durationMs));
          onProgress?.(progress);
          const current = Number.isFinite(video.currentTime) ? video.currentTime : elapsed / 1000;
          drawAt(current);
          if (elapsed >= durationMs) {
            stopRecording();
            return;
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
        stopTimer = setTimeout(stopRecording, durationMs);
      } catch (error) {
        fail(error);
      }
    })();
  });
}

interface WorkerSession {
  acks: Map<number, () => void>;
  done: Promise<ArrayBuffer>;
  fail: (error: Error) => void;
}

function createGifWorker(
  onProgress: (value: number) => void
): { worker: Worker; session: WorkerSession } {
  const worker = new Worker(new URL('./flipbook-gif.worker.ts', import.meta.url), {
    type: 'module'
  });
  const acks = new Map<number, () => void>();
  let resolveDone!: (value: ArrayBuffer) => void;
  let rejectDone!: (error: Error) => void;
  const done = new Promise<ArrayBuffer>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  const fail = (error: Error): void => {
    rejectDone(error);
  };
  worker.onmessage = (event: MessageEvent<FlipbookGifWorkerResponse>) => {
    const data = event.data;
    if (data.type === 'progress') {
      onProgress(data.value);
    } else if (data.type === 'frame-done') {
      const resolve = acks.get(data.index);
      if (resolve) {
        acks.delete(data.index);
        resolve();
      }
    } else if (data.type === 'done') {
      resolveDone(data.bytes);
    } else if (data.type === 'error') {
      fail(new Error(data.message || 'GIF gagal dibuat.'));
    }
  };
  worker.onerror = (event) => fail(new Error(event.message || 'Worker GIF gagal.'));
  return { worker, session: { acks, done, fail } };
}

/** Mengekspor komposisi flipbook menjadi GIF 450 × 800, 50 frame, delay 100 ms. */
export function exportFlipbookGif(
  source: FlipbookExportSource,
  options: FlipbookExportOptions = {}
): Promise<FlipbookGifResult> {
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
    const startedAt = performance.now();
    const { video, url } = loadVideo(source.clip);
    const canvas = document.createElement('canvas');
    canvas.width = FLIPBOOK_GIF_WIDTH;
    canvas.height = FLIPBOOK_GIF_HEIGHT;
    const ctx = context2d(canvas);
    let worker: Worker | undefined;
    let settled = false;

    const cleanup = (): void => {
      signal?.removeEventListener('abort', onAbort);
      worker?.terminate();
      worker = undefined;
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };
    const fail = (error: unknown): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    const onAbort = (): void => fail(createAbortError());
    signal?.addEventListener('abort', onAbort, { once: true });

    void (async () => {
      try {
        await waitForLoaded(video);
        const session = createGifWorker((value) => onProgress?.(value));
        worker = session.worker;
        const request: FlipbookGifWorkerRequest = {
          type: 'start',
          width: FLIPBOOK_GIF_WIDTH,
          height: FLIPBOOK_GIF_HEIGHT,
          delay: FLIPBOOK_GIF_DELAY_MS,
          totalFrames: FLIPBOOK_GIF_FRAMES
        };
        worker.postMessage(request);

        const clipDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
        for (let index = 0; index < FLIPBOOK_GIF_FRAMES; index += 1) {
          if (settled) {
            return;
          }
          const targetTime = Math.min((index * FLIPBOOK_GIF_DELAY_MS + FLIPBOOK_GIF_DELAY_MS / 2) / 1000, Math.max(0, clipDuration - 0.02));
          await seekVideo(video, targetTime);
          if (settled) {
            return;
          }
          drawFlipbookFrame(ctx, {
            cover: source.cover,
            background: source.background,
            filter: source.filter,
            title: source.title,
            timeSec: (index * FLIPBOOK_GIF_DELAY_MS) / 1000,
            width: FLIPBOOK_GIF_WIDTH,
            height: FLIPBOOK_GIF_HEIGHT,
            camera: video
          });
          const image = ctx.getImageData(0, 0, FLIPBOOK_GIF_WIDTH, FLIPBOOK_GIF_HEIGHT);
          const buffer = image.data.buffer.slice(
            image.data.byteOffset,
            image.data.byteOffset + image.data.byteLength
          ) as ArrayBuffer;
          const ack = new Promise<void>((resolveAck, rejectAck) => {
            session.session.acks.set(index, resolveAck);
            const timer = setTimeout(() => rejectAck(new Error('GIF terlalu lama diproses.')), 30_000);
            const original = resolveAck;
            session.session.acks.set(index, () => {
              clearTimeout(timer);
              original();
            });
          });
          const frameRequest: FlipbookGifWorkerRequest = { type: 'frame', index, buffer };
          worker.postMessage(frameRequest, [buffer]);
          await ack;
        }
        const bytes = await session.session.done;
        if (settled) {
          return;
        }
        settled = true;
        const encodeMs = performance.now() - startedAt;
        cleanup();
        resolve({
          blob: new Blob([bytes], { type: 'image/gif' }),
          mime: 'image/gif',
          width: FLIPBOOK_GIF_WIDTH,
          height: FLIPBOOK_GIF_HEIGHT,
          frames: FLIPBOOK_GIF_FRAMES,
          delayMs: FLIPBOOK_GIF_DELAY_MS,
          durationMs: FLIPBOOK_GIF_TOTAL_MS,
          encodeMs,
          fileName: flipbookFileName('gif')
        });
      } catch (error) {
        fail(error);
      }
    })();
  });
}

export { VIDEO_MIME_CANDIDATES };
