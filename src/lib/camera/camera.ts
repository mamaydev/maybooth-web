import type { Facing } from '../session/types';

export const CAMERA_TIMER_OPTIONS = [3, 5, 10] as const;
export const CAMERA_CAPTURE_COUNTS = [3, 4] as const;

export function remainingShots(targetCount: number, frameCount: number): number {
  return Math.max(0, targetCount - frameCount);
}

export function buildVideoConstraints(facing: Facing): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 960 }
    }
  };
}

export type CameraFailure = 'denied' | 'unavailable';

const DENIED_ERRORS = new Set([
  'NotAllowedError',
  'PermissionDeniedError',
  'SecurityError'
]);

/**
 * Memetakan galat `getUserMedia` ke dua keadaan yang punya jalan keluar
 * berbeda di UI: izin ditolak dan kamera tidak tersedia.
 */
export function classifyCameraError(error: unknown): CameraFailure {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name: unknown }).name)
      : '';

  if (DENIED_ERRORS.has(name)) {
    return 'denied';
  }
  return 'unavailable';
}
