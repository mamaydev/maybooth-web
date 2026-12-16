export interface GifWorkerRequest {
  type: 'encode';
  frames: ArrayBuffer[];
  width: number;
  height: number;
  delay: number;
}

export type GifWorkerResponse =
  | { type: 'progress'; value: number }
  | { type: 'done'; bytes: ArrayBuffer }
  | { type: 'error'; message: string };
