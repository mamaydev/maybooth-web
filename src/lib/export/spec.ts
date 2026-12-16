import type { PhotoCount } from '../renderer/strip-spec';

export const STRIP_WIDTH = 900;
export const STRIP_HEIGHT = 2700;

export const GIF_WIDTH = 450;
export const GIF_HEIGHT = 1350;
export const GIF_DELAY_MS = 1250;

export const VIDEO_WIDTH = 450;
export const VIDEO_HEIGHT = 1350;
export const VIDEO_DURATION_MS = 5000;
export const VIDEO_TOLERANCE_MS = 250;
export const VIDEO_FPS = 30;
export const VIDEO_BITRATE = 4_000_000;

export const VIDEO_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm'
] as const;

export type ExportFormat = 'png' | 'gif' | 'video';
export type VideoExtension = 'mp4' | 'webm';

export function selectVideoMime(
  isSupported: (mime: string) => boolean
): string | null {
  for (const mime of VIDEO_MIME_CANDIDATES) {
    try {
      if (isSupported(mime)) {
        return mime;
      }
    } catch {
      // Coba kandidat berikutnya bila pemeriksaan MIME melempar.
    }
  }
  return null;
}

export function baseVideoMime(mime: string): string {
  return mime.split(';')[0]?.trim() || mime;
}

export function videoExtension(mime: string): VideoExtension {
  return baseVideoMime(mime).includes('mp4') ? 'mp4' : 'webm';
}

export function exportFileName(
  count: PhotoCount,
  format: ExportFormat,
  extension?: string
): string {
  const suffix =
    format === 'png' ? 'png' : format === 'gif' ? 'gif' : (extension ?? 'mp4');
  return `maybooth-strip-${count}.${suffix}`;
}

/** Jumlah foto yang terlihat pada frame reveal kumulatif ke-index. */
export function revealCount(frameIndex: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.min(total, Math.max(1, frameIndex + 1));
}

/** Jumlah foto yang terlihat pada video untuk progres 0..1. */
export function videoRevealCount(progress: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  const clamped = Math.min(1, Math.max(0, progress));
  return Math.min(total, 1 + Math.floor(clamped * total));
}
