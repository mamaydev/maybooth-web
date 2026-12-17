/**
 * Kontrak spec strip v2.
 *
 * Renderer membaca seluruh geometri, warna, dan dekorasi dari data. Modul ini
 * memvalidasi spec sebelum dipakai agar kesalahan data tidak menjadi cabang
 * algoritme di dalam renderer.
 */

export const STRIP_SPEC_VERSION = 2;
export const CANVAS_WIDTH = 900;
export const CANVAS_HEIGHT = 2700;
export const PHOTO_COUNTS = [2, 3, 4] as const;

export type PhotoCount = (typeof PHOTO_COUNTS)[number];
export type VariantKey = '2' | '3' | '4';

export interface StripCanvas {
  width: number;
  height: number;
  background: string;
}

export interface StripSlot {
  source: string;
  x: number;
  y: number;
  width: number;
  height: number;
  placeholder: string;
}

interface DecorationBase {
  color: string;
  opacity?: number;
}

export interface RectDecoration extends DecorationBase {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StrokeDecoration extends DecorationBase {
  type: 'stroke';
  x: number;
  y: number;
  width: number;
  height: number;
  lineWidth: number;
}

export interface LineDecoration extends DecorationBase {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lineWidth: number;
}

export interface CircleDecoration extends DecorationBase {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export type StripDecoration =
  | RectDecoration
  | StrokeDecoration
  | LineDecoration
  | CircleDecoration;

export interface StripVariant {
  canvas: StripCanvas;
  slots: StripSlot[];
  decorations: StripDecoration[];
  overlays: StripDecoration[];
}

export interface StripVariants {
  '2'?: StripVariant;
  '3': StripVariant;
  '4': StripVariant;
}

export interface StripDesign {
  version: number;
  id: string;
  name: string;
  isNew?: boolean;
  variants: StripVariants;
}

export interface PhotoTransform {
  zoom: number;
  panX: number;
  panY: number;
}

export interface StripPhoto {
  url: string;
  name: string;
  transform: PhotoTransform;
}

export type PhotoImages = Readonly<Record<string, CanvasImageSource>>;

const ID_PATTERN = /^[a-z0-9-]+$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${label} harus berupa objek.`);
  }
  return value;
}

function readString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${label} harus berupa teks tidak kosong.`);
  }
  return value;
}

function readBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`${label} harus berupa boolean.`);
  }
  return value;
}

function readNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} harus berupa angka terbatas.`);
  }
  return value;
}

function readInteger(value: unknown, label: string, min: number): number {
  const number = readNumber(value, label);
  if (!Number.isInteger(number) || number < min) {
    throw new Error(`${label} harus bilangan bulat minimal ${min}, diterima ${number}.`);
  }
  return number;
}

function readColor(value: unknown, label: string): string {
  const color = readString(value, label);
  if (!HEX_COLOR.test(color)) {
    throw new Error(`${label} harus warna heksadesimal enam digit, diterima "${color}".`);
  }
  return color;
}

function readOpacity(value: unknown, label: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const opacity = readNumber(value, label);
  if (opacity < 0 || opacity > 1) {
    throw new Error(`${label} harus berada di antara 0 dan 1, diterima ${opacity}.`);
  }
  return opacity;
}

function assertInsideCanvas(
  x: number,
  y: number,
  width: number,
  height: number,
  label: string
): void {
  if (x < 0 || y < 0) {
    throw new Error(`${label} tidak boleh berada di luar kanvas.`);
  }
  if (x + width > CANVAS_WIDTH || y + height > CANVAS_HEIGHT) {
    throw new Error(`${label} melewati batas kanvas ${CANVAS_WIDTH} × ${CANVAS_HEIGHT}.`);
  }
}

function parseSlot(value: unknown, index: number): StripSlot {
  const slot = readRecord(value, `Slot ${index + 1}`);
  const source = readString(slot.source, `Slot ${index + 1} source`);
  const expected = `frame-${index + 1}`;
  if (source !== expected) {
    throw new Error(`Slot ${index + 1} harus memakai source "${expected}", diterima "${source}".`);
  }

  const x = readInteger(slot.x, `Slot ${index + 1} x`, 0);
  const y = readInteger(slot.y, `Slot ${index + 1} y`, 0);
  const width = readInteger(slot.width, `Slot ${index + 1} width`, 1);
  const height = readInteger(slot.height, `Slot ${index + 1} height`, 1);
  assertInsideCanvas(x, y, width, height, `Slot ${index + 1}`);
  const placeholder = readColor(slot.placeholder, `Slot ${index + 1} placeholder`);

  return { source, x, y, width, height, placeholder };
}

function parseDecoration(
  value: unknown,
  label: string,
  layer: 'decorations' | 'overlays'
): StripDecoration {
  const element = readRecord(value, label);
  const type = readString(element.type, `${label} type`);
  const color = readColor(element.color, `${label} color`);
  const opacity = readOpacity(element.opacity, `${label} opacity`);

  switch (type) {
    case 'rect':
    case 'stroke': {
      const x = readInteger(element.x, `${label} x`, 0);
      const y = readInteger(element.y, `${label} y`, 0);
      const width = readInteger(element.width, `${label} width`, 1);
      const height = readInteger(element.height, `${label} height`, 1);
      assertInsideCanvas(x, y, width, height, label);
      if (type === 'rect') {
        return { type, x, y, width, height, color, ...(opacity === undefined ? {} : { opacity }) };
      }
      const lineWidth = readInteger(element.lineWidth, `${label} lineWidth`, 1);
      return {
        type,
        x,
        y,
        width,
        height,
        lineWidth,
        color,
        ...(opacity === undefined ? {} : { opacity })
      };
    }
    case 'line': {
      const x1 = readInteger(element.x1, `${label} x1`, 0);
      const y1 = readInteger(element.y1, `${label} y1`, 0);
      const x2 = readInteger(element.x2, `${label} x2`, 0);
      const y2 = readInteger(element.y2, `${label} y2`, 0);
      if (x1 > CANVAS_WIDTH || x2 > CANVAS_WIDTH || y1 > CANVAS_HEIGHT || y2 > CANVAS_HEIGHT) {
        throw new Error(`${label} melewati batas kanvas ${CANVAS_WIDTH} × ${CANVAS_HEIGHT}.`);
      }
      const lineWidth = readInteger(element.lineWidth, `${label} lineWidth`, 1);
      return { type, x1, y1, x2, y2, lineWidth, color, ...(opacity === undefined ? {} : { opacity }) };
    }
    case 'circle': {
      const cx = readInteger(element.cx, `${label} cx`, 0);
      const cy = readInteger(element.cy, `${label} cy`, 0);
      const r = readInteger(element.r, `${label} r`, 1);
      assertInsideCanvas(cx - r, cy - r, r * 2, r * 2, label);
      return { type, cx, cy, r, color, ...(opacity === undefined ? {} : { opacity }) };
    }
    default:
      throw new Error(`${label} memakai tipe dekorasi "${type}" yang tidak didukung di ${layer}.`);
  }
}

function parseVariant(value: unknown, count: PhotoCount): StripVariant {
  const variant = readRecord(value, `Varian ${count}`);
  const canvas = readRecord(variant.canvas, `Varian ${count} canvas`);
  const width = readInteger(canvas.width, `Varian ${count} canvas.width`, 1);
  const height = readInteger(canvas.height, `Varian ${count} canvas.height`, 1);
  if (width !== CANVAS_WIDTH || height !== CANVAS_HEIGHT) {
    throw new Error(
      `Varian ${count} harus memakai kanvas ${CANVAS_WIDTH} × ${CANVAS_HEIGHT}, diterima ${width} × ${height}.`
    );
  }
  const background = readColor(canvas.background, `Varian ${count} background`);

  if (!Array.isArray(variant.slots)) {
    throw new Error(`Varian ${count} slots harus berupa array.`);
  }
  if (variant.slots.length !== count) {
    throw new Error(
      `Varian ${count} harus memiliki ${count} slot, diterima ${variant.slots.length}.`
    );
  }
  const slots = variant.slots.map((slot, index) => parseSlot(slot, index));

  const parseLayer = (layer: 'decorations' | 'overlays'): StripDecoration[] => {
    const raw = variant[layer];
    if (raw === undefined) {
      return [];
    }
    if (!Array.isArray(raw)) {
      throw new Error(`Varian ${count} ${layer} harus berupa array.`);
    }
    return raw.map((element, index) =>
      parseDecoration(element, `Varian ${count} ${layer} ${index + 1}`, layer)
    );
  };

  return {
    canvas: { width, height, background },
    slots,
    decorations: parseLayer('decorations'),
    overlays: parseLayer('overlays')
  };
}

/**
 * Memvalidasi spec mentah dan mengembalikan desain bertipe. Melempar galat yang
 * menyebut field bermasalah agar katalog dapat diuji sebelum dirilis.
 */
export function validateDesign(value: unknown): StripDesign {
  const design = readRecord(value, 'Desain');
  const version = readInteger(design.version, 'Desain version', 0);
  if (version !== STRIP_SPEC_VERSION) {
    throw new Error(
      `Versi spesifikasi ${version} tidak didukung; gunakan versi ${STRIP_SPEC_VERSION}.`
    );
  }

  const id = readString(design.id, 'Desain id');
  if (!ID_PATTERN.test(id)) {
    throw new Error(`Desain id "${id}" harus memakai huruf kecil, angka, dan tanda hubung.`);
  }

  const name = readString(design.name, 'Desain name');
  if (name.length > 40) {
    throw new Error(`Desain name maksimal 40 karakter, diterima ${name.length}.`);
  }

  const isNew = design.isNew === undefined ? undefined : readBoolean(design.isNew, 'Desain isNew');
  const variants = readRecord(design.variants, 'Desain variants');

  for (const key of Object.keys(variants)) {
    if (key !== '2' && key !== '3' && key !== '4') {
      throw new Error(
        `Desain ${name} memakai kunci varian "${key}" yang tidak didukung; gunakan "2", "3", atau "4".`
      );
    }
  }
  if (variants['3'] === undefined || variants['4'] === undefined) {
    throw new Error(`Desain ${name} harus memiliki varian 3 dan 4 foto.`);
  }

  const parsedVariants: StripVariants = {
    '3': parseVariant(variants['3'], 3),
    '4': parseVariant(variants['4'], 4)
  };
  if (variants['2'] !== undefined) {
    const variant2 = parseVariant(variants['2'], 2);
    parsedVariants['2'] = variant2;
  }

  return {
    version,
    id,
    name,
    ...(isNew === undefined ? {} : { isNew }),
    variants: parsedVariants
  };
}

export function isPhotoCount(value: number): value is PhotoCount {
  return value === 2 || value === 3 || value === 4;
}

/** Apakah desain menyediakan varian untuk jumlah foto yang diminta. */
export function supportsPhotoCount(design: StripDesign, count: number): boolean {
  if (!isPhotoCount(count)) {
    return false;
  }
  return design.variants[String(count) as VariantKey] !== undefined;
}

/**
 * Mengambil varian yang tepat atau melempar alasan yang bisa ditampilkan saat
 * desain tidak mendukung jumlah foto yang diminta.
 */
export function resolveVariant(design: StripDesign, count: number): StripVariant {
  if (!isPhotoCount(count)) {
    throw new Error(`Jumlah foto harus 2, 3, atau 4, diterima ${count}.`);
  }
  const variant = design.variants[String(count) as VariantKey];
  if (!variant) {
    throw new Error(`Desain ${design.name} tidak mendukung ${count} foto.`);
  }
  return variant;
}
