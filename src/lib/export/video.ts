import type { StripRenderSource } from '../renderer/strip-source';
import { createAbortError } from './abort';
import { renderRevealFrame } from './render';
import {
  baseVideoMime,
  selectVideoMime,
  STRIP_WIDTH,
  VIDEO_BITRATE,
  VIDEO_DURATION_MS,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  videoExtension,
  videoRevealCount,
  type VideoExtension
} from './spec';

export interface EncodeVideoOptions {
  signal?: AbortSignal;
  onProgress?: (value: number) => void;
  durationMs?: number;
}

export interface VideoResult {
  blob: Blob;
  mime: string;
  extension: VideoExtension;
  durationMs: number;
  width: number;
  height: number;
}

export function supportedVideoMime(): string | null {
  if (typeof MediaRecorder === 'undefined') {
    return null;
  }
  if (
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return null;
  }
  return selectVideoMime((mime) => MediaRecorder.isTypeSupported(mime));
}

function createCaptureCanvas(firstFrame: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_WIDTH;
  canvas.height = VIDEO_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Konteks Canvas 2D tidak tersedia.');
  }
  context.drawImage(firstFrame, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  return canvas;
}

export function encodeVideo(
  source: StripRenderSource,
  options: EncodeVideoOptions = {}
): Promise<VideoResult> {
  const { signal, onProgress } = options;
  const durationMs = options.durationMs ?? VIDEO_DURATION_MS;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const mime = supportedVideoMime();
    if (!mime) {
      reject(new Error('Peramban ini tidak mendukung pembuatan video.'));
      return;
    }

    let frames: HTMLCanvasElement[];
    let canvas: HTMLCanvasElement;
    try {
      const scale = VIDEO_WIDTH / STRIP_WIDTH;
      frames = [];
      for (let visible = 1; visible <= source.photoCount; visible += 1) {
        frames.push(renderRevealFrame(source, visible, scale));
      }
      canvas = createCaptureCanvas(frames[0] as HTMLCanvasElement);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    let stream: MediaStream | undefined;
    let recorder: MediaRecorder;
    try {
      stream = canvas.captureStream(VIDEO_FPS);
      recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: VIDEO_BITRATE
      });
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      stream.getTracks().forEach((track) => track.stop());
      reject(new Error('Konteks Canvas 2D tidak tersedia.'));
      return;
    }

    const chunks: Blob[] = [];
    let settled = false;
    let rafId = 0;
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    let startedAt = 0;

    const stopTracks = (): void => {
      stream.getTracks().forEach((track) => track.stop());
    };
    const cleanup = (): void => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (safetyTimer !== undefined) {
        clearTimeout(safetyTimer);
        safetyTimer = undefined;
      }
      signal?.removeEventListener('abort', onAbort);
      stopTracks();
    };

    const drawFrame = (progress: number): void => {
      const visible = videoRevealCount(progress, source.photoCount);
      const frame = frames[visible - 1] ?? frames[frames.length - 1];
      if (!frame) {
        return;
      }
      context.drawImage(frame, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
    };

    const fail = (error: unknown): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Recorder sudah berhenti.
        }
      }
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    const onAbort = (): void => {
      fail(createAbortError());
    };

    const finish = (): void => {
      if (settled) {
        return;
      }
      // Saat onstop terpanggil, seluruh chunk sudah diterima.
      settled = true;
      cleanup();
      const blob = new Blob(chunks, { type: baseVideoMime(mime) });
      resolve({
        blob,
        mime,
        extension: videoExtension(mime),
        durationMs: performance.now() - startedAt,
        width: VIDEO_WIDTH,
        height: VIDEO_HEIGHT
      });
    };

    const stopRecorder = (): void => {
      if (settled) {
        return;
      }
      drawFrame(1);
      onProgress?.(1);
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (safetyTimer !== undefined) {
        clearTimeout(safetyTimer);
        safetyTimer = undefined;
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch (error) {
          fail(error);
        }
      } else {
        finish();
      }
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    recorder.ondataavailable = (event) => {
      if (!settled && event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };
    recorder.onerror = () => {
      fail(new Error('Perekaman video gagal.'));
    };
    recorder.onstop = () => {
      if (settled) {
        return;
      }
      finish();
    };

    try {
      recorder.start(100);
      startedAt = performance.now();
      onProgress?.(0);
      const tick = (): void => {
        if (settled) {
          return;
        }
        const elapsed = performance.now() - startedAt;
        const progress = Math.min(1, elapsed / durationMs);
        drawFrame(progress);
        onProgress?.(progress);
        if (elapsed >= durationMs) {
          stopRecorder();
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      safetyTimer = setTimeout(() => {
        if (!settled) {
          stopRecorder();
        }
      }, durationMs + 1000);
    } catch (error) {
      fail(error);
    }
  });
}
