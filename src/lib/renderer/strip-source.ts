import type { PhotoCount, StripDesign, StripPhoto } from './strip-spec';

/** Input lengkap untuk merender strip di luar komponen pratinjau. */
export interface StripRenderSource {
  design: StripDesign;
  photoCount: PhotoCount;
  photos: readonly StripPhoto[];
  images: Readonly<Record<string, HTMLCanvasElement>>;
  paperColor?: string;
}

/** Keadaan pratinjau yang dikirim ke induk untuk dipakai dialog hasil. */
export interface StripPreviewState {
  ready: boolean;
  source: StripRenderSource | null;
}
