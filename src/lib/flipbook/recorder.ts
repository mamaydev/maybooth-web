import { classifyCameraError } from '../camera/camera';
import { createAbortError } from '../export/abort';
import { selectVideoMime, VIDEO_MIME_CANDIDATES, baseVideoMime } from '../export/spec';
import { FLIPBOOK_RECORD_DURATION_MS } from './spec';

export interface RecordedClip {
  blob: Blob;
  mime: string;
  durationMs: number;
  sizeBytes: number;
}

export interface RecordFlipbookOptions {
  stream: MediaStream;
  durationMs?: number;
  signal?: AbortSignal;
  onProgress?: (value: number) => void;
}

export function flipbookCameraConstraints(): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: 'user' },
      width: { ideal: 720 },
      height: { ideal: 1280 },
      frameRate: { ideal: 30 }
    }
  };
}

export async function startFlipbookCamera(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('Kamera tidak tersedia.', 'NotFoundError');
  }
  try {
    return await navigator.mediaDevices.getUserMedia(flipbookCameraConstraints());
  } catch (error) {
    throw new Error(classifyCameraError(error), { cause: error });
  }
}

export function stopMediaStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((track) => track.stop());
}

export function selectRecordingMime(
  isSupported: (mime: string) => boolean = (mime) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)
): string | null {
  return selectVideoMime(isSupported);
}

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && selectRecordingMime() !== null;
}

export { VIDEO_MIME_CANDIDATES, baseVideoMime };

/**
 * Merekam klip mentah kamera selama `durationMs` (default 5.000 ms).
 * Pembatalan menghentikan recorder, membuang chunk, dan menolak dengan AbortError.
 */
export function recordFlipbookClip(options: RecordFlipbookOptions): Promise<RecordedClip> {
  const { stream, signal, onProgress } = options;
  const durationMs = options.durationMs ?? FLIPBOOK_RECORD_DURATION_MS;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      reject(new Error('Peramban ini tidak mendukung perekaman video.'));
      return;
    }
    const mime = selectRecordingMime();
    if (!mime) {
      reject(new Error('Peramban ini tidak mendukung format perekaman video.'));
      return;
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 4_000_000
      });
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    const chunks: Blob[] = [];
    let settled = false;
    let startedAt = 0;
    let stoppedAt = 0;
    let rafId = 0;
    let stopTimer: ReturnType<typeof setTimeout> | undefined;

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
    };

    const fail = (error: unknown): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      chunks.length = 0;
      if (recorder.state !== 'inactive') {
        try {
          recorder.onstop = null;
          recorder.ondataavailable = null;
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
    signal?.addEventListener('abort', onAbort, { once: true });

    const updateProgress = (): void => {
      if (settled) {
        return;
      }
      const elapsed = performance.now() - startedAt;
      onProgress?.(Math.min(1, Math.max(0, elapsed / durationMs)));
      if (elapsed < durationMs) {
        rafId = requestAnimationFrame(updateProgress);
      }
    };

    const stopNow = (): void => {
      if (settled) {
        return;
      }
      stoppedAt = performance.now();
      onProgress?.(1);
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch (error) {
          fail(error);
        }
      }
    };

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };
    recorder.onerror = (event) => {
      fail(new Error((event as unknown as { error?: Error }).error?.message ?? 'Perekaman gagal.'));
    };
    recorder.onstop = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      const blob = new Blob(chunks, { type: baseVideoMime(mime) });
      const measured = stoppedAt > 0 ? stoppedAt - startedAt : performance.now() - startedAt;
      resolve({
        blob,
        mime,
        durationMs: measured,
        sizeBytes: blob.size
      });
    };

    try {
      recorder.start(250);
      startedAt = performance.now();
      onProgress?.(0);
      rafId = requestAnimationFrame(updateProgress);
      stopTimer = setTimeout(stopNow, durationMs);
    } catch (error) {
      fail(error);
    }
  });
}
