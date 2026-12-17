export type FlipbookGifWorkerRequest =
  | { type: 'start'; width: number; height: number; delay: number; totalFrames: number }
  | { type: 'frame'; index: number; buffer: ArrayBuffer };

export type FlipbookGifWorkerResponse =
  | { type: 'ready' }
  | { type: 'progress'; value: number }
  | { type: 'frame-done'; index: number }
  | { type: 'done'; bytes: ArrayBuffer }
  | { type: 'error'; message: string };
