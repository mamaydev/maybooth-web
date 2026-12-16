import { MAX_FRAMES, type Frame } from './types';

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 3;
export const PAN_MIN = -50;
export const PAN_MAX = 50;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

export function normalizeFrame(frame: Frame): Frame {
  return {
    ...frame,
    zoom: clamp(frame.zoom, ZOOM_MIN, ZOOM_MAX),
    panX: clamp(frame.panX, PAN_MIN, PAN_MAX),
    panY: clamp(frame.panY, PAN_MIN, PAN_MAX)
  };
}

export function addFrame(
  frames: readonly Frame[],
  frame: Frame,
  maxFrames = MAX_FRAMES
): Frame[] {
  if (frames.length >= maxFrames) {
    return [...frames];
  }
  return [...frames, normalizeFrame(frame)];
}

export function replaceFrame(frames: readonly Frame[], id: string, next: Frame): Frame[] {
  return frames.map((frame) => (frame.id === id ? normalizeFrame({ ...next, id }) : frame));
}

export function removeFrame(frames: readonly Frame[], id: string): Frame[] {
  return frames.filter((frame) => frame.id !== id);
}

export function updateFrameTransform(
  frames: readonly Frame[],
  id: string,
  patch: Partial<Pick<Frame, 'zoom' | 'panX' | 'panY'>>
): Frame[] {
  return frames.map((frame) =>
    frame.id === id
      ? normalizeFrame({
          ...frame,
          zoom: patch.zoom ?? frame.zoom,
          panX: patch.panX ?? frame.panX,
          panY: patch.panY ?? frame.panY
        })
      : frame
  );
}

export function frameTransformStyle(frame: Frame): string {
  return `translate(${frame.panX}%, ${frame.panY}%) scale(${frame.zoom})`;
}
