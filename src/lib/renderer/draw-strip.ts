/**
 * Menggambar strip dari spec v2 ke Canvas 2D.
 *
 * Semua posisi berasal dari spec. Fungsi ini tidak mengenal ID desain dan tidak
 * melakukan I/O; pemanggil menyediakan gambar yang sudah didekode.
 */

import {
  resolveVariant,
  type PhotoCount,
  type PhotoImages,
  type StripDecoration,
  type StripDesign,
  type StripPhoto,
  type StripSlot,
  type StripVariant
} from './strip-spec';

export interface DrawStripOptions {
  design: StripDesign;
  photoCount: PhotoCount;
  photos: readonly StripPhoto[];
  images: PhotoImages;
  /** Warna kertas pengganti; bila kosong, pakai background varian desain. */
  paperColor?: string;
  /** Skala keluaran; 1 berarti kanvas kanonik 900 × 2700. */
  scale?: number;
}

const ZOOM_MIN = 1;
const ZOOM_MAX = 3;
const PAN_MIN = -50;
const PAN_MAX = 50;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  const candidate = source as {
    naturalWidth?: number;
    naturalHeight?: number;
    videoWidth?: number;
    videoHeight?: number;
    width?: number;
    height?: number;
  };
  return {
    width: candidate.naturalWidth ?? candidate.videoWidth ?? candidate.width ?? 0,
    height: candidate.naturalHeight ?? candidate.videoHeight ?? candidate.height ?? 0
  };
}

function applyPaint(
  context: CanvasRenderingContext2D,
  decoration: StripDecoration,
  draw: () => void
): void {
  context.save();
  context.globalAlpha = decoration.opacity ?? 1;
  context.fillStyle = decoration.color;
  context.strokeStyle = decoration.color;
  draw();
  context.restore();
}

function drawDecoration(
  context: CanvasRenderingContext2D,
  decoration: StripDecoration
): void {
  switch (decoration.type) {
    case 'rect':
      applyPaint(context, decoration, () => {
        context.fillRect(decoration.x, decoration.y, decoration.width, decoration.height);
      });
      break;
    case 'stroke':
      applyPaint(context, decoration, () => {
        context.lineWidth = decoration.lineWidth;
        context.strokeRect(
          decoration.x,
          decoration.y,
          decoration.width,
          decoration.height
        );
      });
      break;
    case 'line':
      applyPaint(context, decoration, () => {
        context.lineWidth = decoration.lineWidth;
        context.beginPath();
        context.moveTo(decoration.x1, decoration.y1);
        context.lineTo(decoration.x2, decoration.y2);
        context.stroke();
      });
      break;
    case 'circle':
      applyPaint(context, decoration, () => {
        context.beginPath();
        context.arc(decoration.cx, decoration.cy, decoration.r, 0, Math.PI * 2);
        context.fill();
      });
      break;
  }
}

function fillSlot(
  context: CanvasRenderingContext2D,
  slot: StripSlot,
  color: string
): void {
  context.fillStyle = color;
  context.fillRect(slot.x, slot.y, slot.width, slot.height);
}

function drawPhoto(
  context: CanvasRenderingContext2D,
  slot: StripSlot,
  photo: StripPhoto,
  image: CanvasImageSource
): boolean {
  const size = sourceSize(image);
  if (size.width <= 0 || size.height <= 0) {
    return false;
  }

  const zoom = clamp(photo.transform.zoom, ZOOM_MIN, ZOOM_MAX);
  const panX = clamp(photo.transform.panX, PAN_MIN, PAN_MAX);
  const panY = clamp(photo.transform.panY, PAN_MIN, PAN_MAX);
  const baseScale = Math.max(slot.width / size.width, slot.height / size.height);
  const scale = baseScale * zoom;
  const drawWidth = size.width * scale;
  const drawHeight = size.height * scale;
  const centerX = slot.x + slot.width / 2 + (panX / 100) * slot.width;
  const centerY = slot.y + slot.height / 2 + (panY / 100) * slot.height;

  context.save();
  context.beginPath();
  context.rect(slot.x, slot.y, slot.width, slot.height);
  context.clip();
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    image,
    centerX - drawWidth / 2,
    centerY - drawHeight / 2,
    drawWidth,
    drawHeight
  );
  context.restore();
  return true;
}

function drawVariant(
  context: CanvasRenderingContext2D,
  variant: StripVariant,
  photos: readonly StripPhoto[],
  images: PhotoImages,
  paperColor?: string
): void {
  context.fillStyle = paperColor ?? variant.canvas.background;
  context.fillRect(0, 0, variant.canvas.width, variant.canvas.height);

  for (const decoration of variant.decorations) {
    drawDecoration(context, decoration);
  }

  for (const [index, slot] of variant.slots.entries()) {
    const photo = photos[index];
    const image = photo ? images[photo.url] : undefined;
    const drawn = photo && image ? drawPhoto(context, slot, photo, image) : false;
    if (!drawn) {
      fillSlot(context, slot, slot.placeholder);
    }
  }

  for (const overlay of variant.overlays) {
    drawDecoration(context, overlay);
  }
}

/**
 * Menggambar satu strip dan mengembalikan durasi gambar dalam milidetik.
 *
 * Durasi mencakup flush piksel: pembacaan 1×1 piksel memaksa rasterisasi yang
 * biasanya ditunda Canvas, sehingga angka P-02 mencerminkan biaya gambar nyata,
 * bukan hanya antrean perintah.
 */
export function drawStrip(
  canvas: HTMLCanvasElement,
  options: DrawStripOptions
): number {
  const { design, photoCount, photos, images, paperColor } = options;
  const scale = options.scale ?? 1;
  const variant = resolveVariant(design, photoCount);

  canvas.width = Math.round(variant.canvas.width * scale);
  canvas.height = Math.round(variant.canvas.height * scale);

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Konteks Canvas 2D tidak tersedia.');
  }

  const started = performance.now();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.scale(scale, scale);
  drawVariant(context, variant, photos, images, paperColor);
  context.getImageData(0, 0, 1, 1);
  return performance.now() - started;
}
