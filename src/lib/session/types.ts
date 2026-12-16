export type FrameSource = 'camera' | 'upload';

export interface Frame {
  id: string;
  source: FrameSource;
  url: string;
  name: string;
  zoom: number;
  panX: number;
  panY: number;
}

export const MAX_FRAMES = 4;

export const CAPTURE_COUNTS = [3, 4] as const;
export type CaptureCount = (typeof CAPTURE_COUNTS)[number];

export const TIMER_OPTIONS = [3, 5, 10] as const;
export type TimerSeconds = (typeof TIMER_OPTIONS)[number];

export type Facing = 'user' | 'environment';

export interface SessionDefaults {
  targetCount: CaptureCount;
  timerSeconds: TimerSeconds;
  mirror: boolean;
  facing: Facing;
  sound: boolean;
}

export const SESSION_DEFAULTS: SessionDefaults = {
  targetCount: 4,
  timerSeconds: 3,
  mirror: true,
  facing: 'user',
  sound: true
};
