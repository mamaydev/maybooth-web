import type { Catalog } from '../catalog/types';
import { canvasToPngBlob } from '../export/png';
import { renderStrip } from '../export/render';
import { exportFileName } from '../export/spec';
import {
  countPersonPixels,
  processPhoto,
  type MaskData
} from '../renderer/photo-pipeline';
import { segmentPhoto } from '../renderer/segmenter';
import type { PhotoCount, StripPhoto } from '../renderer/strip-spec';
import type { StripRenderSource } from '../renderer/strip-source';
import { resolveRoomLooks, type ResolvedRoomLooks } from './settings';
import { framesInMemberOrder } from './state';
import type { RoomFrame, RoomSnapshot } from './types';

export interface RoomCompositeProgress {
  phase: 'download' | 'process' | 'encode';
  done: number;
  total: number;
}

export interface RoomCompositeResult {
  blob: Blob;
  fileName: string;
  designName: string;
  photoCount: PhotoCount;
  looks: ResolvedRoomLooks;
  frameIds: string[];
}

export interface RoomCompositeOptions {
  snapshot: RoomSnapshot;
  catalog: Catalog;
  loadFrame: (frame: RoomFrame, signal?: AbortSignal) => Promise<Blob>;
  onProgress?: (progress: RoomCompositeProgress) => void;
  signal?: AbortSignal;
  segment?: typeof segmentPhoto;
}

export function roomExportFileName(capacity: number): string {
  const count: PhotoCount =
    capacity === 2 || capacity === 3 || capacity === 4 ? capacity : 4;
  return exportFileName(count, 'png');
}

export function roomFrameSequence(snapshot: RoomSnapshot): RoomFrame[] {
  const capacity =
    snapshot.room.capacity === 2 ||
    snapshot.room.capacity === 3 ||
    snapshot.room.capacity === 4
      ? snapshot.room.capacity
      : snapshot.members.length;
  const ordered = framesInMemberOrder(snapshot);
  const uploadedMembers = new Set(
    ordered.map((frame) => frame.participant_id)
  );
  const complete =
    snapshot.members.length > 0 &&
    snapshot.members.every((member) => uploadedMembers.has(member.id));
  if (!complete || ordered.length === 0) {
    throw new Error('Frame room belum lengkap.');
  }
  // Bila room dimulai dengan anggota lebih sedikit dari kapasitas, slot
  // sisanya memakai placeholder desain seperti renderer strip.
  return ordered.slice(0, capacity);
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('Penyusunan strip dibatalkan.');
    error.name = 'AbortError';
    throw error;
  }
}

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Frame room tidak dapat dibaca sebagai gambar.'));
    };
    image.src = url;
  });
}

/**
 * Menyusun strip room di klien dari frame ternormalisasi backend.
 *
 * Urutan frame mengikuti urutan anggota pada snapshot (lalu sisa frame) agar
 * seluruh peserta dengan input yang sama menghasilkan PNG identik. Bila latar
 * dipilih dan segmentasi gagal, seluruh foto memakai tanpa latar seperti
 * perilaku pratinjau booth.
 */
export async function composeRoomStrip(
  options: RoomCompositeOptions
): Promise<RoomCompositeResult> {
  const { snapshot, catalog, loadFrame, onProgress, signal } = options;
  const capacity = snapshot.room.capacity;
  const photoCount: PhotoCount =
    capacity === 2 || capacity === 3 || capacity === 4 ? capacity : 4;
  const looks = resolveRoomLooks(catalog, snapshot.room.settings, photoCount);
  const frames = roomFrameSequence(snapshot);
  const total = frames.length;

  throwIfAborted(signal);

  onProgress?.({ phase: 'download', done: 0, total });
  const blobs: Blob[] = [];
  for (const [index, frame] of frames.entries()) {
    throwIfAborted(signal);
    const blob = await loadFrame(frame, signal);
    blobs.push(blob);
    onProgress?.({ phase: 'download', done: index + 1, total });
  }

  const images: HTMLImageElement[] = [];
  for (const blob of blobs) {
    throwIfAborted(signal);
    images.push(await blobToImage(blob));
  }

  const segment = options.segment ?? segmentPhoto;
  const masks: Array<MaskData | undefined> = [];
  let backdropUsable = Boolean(looks.backdrop);
  if (looks.backdrop) {
    for (const [index, image] of images.entries()) {
      throwIfAborted(signal);
      try {
        const mask = await segment(image);
        if (countPersonPixels(mask) === 0) {
          backdropUsable = false;
          break;
        }
        masks[index] = mask;
      } catch {
        backdropUsable = false;
        break;
      }
    }
  }

  onProgress?.({ phase: 'process', done: 0, total });
  const canvases: HTMLCanvasElement[] = [];
  for (const [index, image] of images.entries()) {
    throwIfAborted(signal);
    const processed = processPhoto(image, {
      filter: looks.filter,
      backdrop: backdropUsable ? (looks.backdrop ?? undefined) : undefined,
      mask: backdropUsable ? masks[index] : undefined
    });
    canvases.push(processed.canvas);
    onProgress?.({ phase: 'process', done: index + 1, total });
  }

  const photos: StripPhoto[] = canvases.map((_, index) => ({
    url: `room-frame-${index + 1}`,
    name: `room-frame-${index + 1}.jpg`,
    transform: { zoom: 1, panX: 0, panY: 0 }
  }));
  const imageMap: Record<string, HTMLCanvasElement> = {};
  for (const [index, photo] of photos.entries()) {
    const canvas = canvases[index];
    if (canvas) {
      imageMap[photo.url] = canvas;
    }
  }

  onProgress?.({ phase: 'encode', done: 0, total: 1 });
  const source: StripRenderSource = {
    design: looks.design,
    photoCount,
    photos,
    images: imageMap,
    paperColor: looks.paper.color
  };
  const canvas = renderStrip(source);
  const blob = await canvasToPngBlob(canvas, { signal });
  throwIfAborted(signal);
  onProgress?.({ phase: 'encode', done: 1, total: 1 });

  return {
    blob,
    fileName: roomExportFileName(photoCount),
    designName: looks.design.name,
    photoCount,
    looks,
    frameIds: frames.map((frame) => frame.id)
  };
}
