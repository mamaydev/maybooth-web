export const FLIPBOOK_COVER_SPEC_VERSION = 1;
export const VIDEO_BACKGROUND_SPEC_VERSION = 1;
export const FLIPBOOK_CANVAS_WIDTH = 720;
export const FLIPBOOK_CANVAS_HEIGHT = 1280;
export const FLIPBOOK_GIF_WIDTH = 450;
export const FLIPBOOK_GIF_HEIGHT = 800;
export const FLIPBOOK_RECORD_DURATION_MS = 5000;
export const FLIPBOOK_RECORD_TOLERANCE_MS = 100;
export const FLIPBOOK_VIDEO_WIDTH = 720;
export const FLIPBOOK_VIDEO_HEIGHT = 1280;
export const FLIPBOOK_VIDEO_FPS = 30;
export const FLIPBOOK_VIDEO_BITRATE = 4_000_000;
export const FLIPBOOK_VIDEO_DURATION_MS = 5000;
export const FLIPBOOK_VIDEO_TOLERANCE_MS = 250;
export const FLIPBOOK_GIF_DELAY_MS = 100;
export const FLIPBOOK_GIF_FRAMES = 50;
export const FLIPBOOK_GIF_TOTAL_MS = FLIPBOOK_GIF_DELAY_MS * FLIPBOOK_GIF_FRAMES;

const ID_PATTERN = /^[a-z0-9-]+$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export interface FlipbookDecor {
  type: 'rect' | 'stroke' | 'line' | 'circle';
  color: string;
  opacity?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  lineWidth?: number;
  cx?: number;
  cy?: number;
  r?: number;
}

export interface FlipbookRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlipbookTitleArea extends FlipbookRect {
  align: 'left' | 'center' | 'right';
  color: string;
  fontSize: number;
}

export interface FlipbookCoverSpec {
  version: number;
  id: string;
  name: string;
  canvas: { width: number; height: number; background: string };
  window: FlipbookRect;
  titleArea: FlipbookTitleArea;
  decorations: readonly FlipbookDecor[];
  overlays: readonly FlipbookDecor[];
}

export type VideoBackgroundMotion =
  | 'wave-bands'
  | 'bokeh'
  | 'cloud-drift'
  | 'twinkle'
  | 'moving-stripes'
  | 'gradient-mist';

export const VIDEO_BACKGROUND_MOTIONS: readonly VideoBackgroundMotion[] = [
  'wave-bands',
  'bokeh',
  'cloud-drift',
  'twinkle',
  'moving-stripes',
  'gradient-mist'
];

export interface VideoBackgroundSpec {
  version: number;
  id: string;
  name: string;
  motion: VideoBackgroundMotion;
  palette: readonly string[];
  speed: number;
  seed?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${label} harus berupa objek.`);
  }
  return value;
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${label} harus berupa teks tidak kosong.`);
  }
  return value;
}

function numberValue(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} harus berupa angka terbatas.`);
  }
  return value;
}

function integer(value: unknown, label: string, min: number, max?: number): number {
  const n = numberValue(value, label);
  if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
    throw new Error(`${label} harus bilangan bulat ${min}${max !== undefined ? `–${max}` : '+'}.`);
  }
  return n;
}

function color(value: unknown, label: string): string {
  const c = text(value, label);
  if (!HEX_COLOR.test(c)) {
    throw new Error(`${label} harus warna heksadesimal enam digit.`);
  }
  return c;
}

function idValue(value: unknown, label: string): string {
  const id = text(value, label);
  if (!ID_PATTERN.test(id)) {
    throw new Error(`${label} tidak valid.`);
  }
  return id;
}

function nameValue(value: unknown, label: string): string {
  const name = text(value, label);
  if (name.length > 40) {
    throw new Error(`${label} maksimal 40 karakter.`);
  }
  return name;
}

function rect(value: unknown, label: string, minWidth = 1): FlipbookRect {
  const r = record(value, label);
  const x = integer(r.x, `${label}.x`, 0);
  const y = integer(r.y, `${label}.y`, 0);
  const width = integer(r.width, `${label}.width`, minWidth);
  const height = integer(r.height, `${label}.height`, minWidth);
  if (x + width > FLIPBOOK_CANVAS_WIDTH || y + height > FLIPBOOK_CANVAS_HEIGHT) {
    throw new Error(`${label} melewati kanvas.`);
  }
  return { x, y, width, height };
}

function decorList(value: unknown, label: string): FlipbookDecor[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`${label} harus array.`);
  }
  return value.map((entry, index) => {
    const d = record(entry, `${label}[${index}]`);
    const type = text(d.type, `${label}[${index}].type`);
    const c = color(d.color, `${label}[${index}].color`);
    let opacity: number | undefined;
    if (d.opacity !== undefined) {
      opacity = numberValue(d.opacity, `${label}[${index}].opacity`);
      if (opacity < 0 || opacity > 1) {
        throw new Error(`${label}[${index}].opacity di luar 0–1.`);
      }
    }
    if (type === 'rect' || type === 'stroke') {
      const r = rect(d, `${label}[${index}]`);
      if (type === 'rect') {
        return { type, color: c, ...(opacity !== undefined ? { opacity } : {}), ...r };
      }
      const lineWidth = integer(d.lineWidth, `${label}[${index}].lineWidth`, 1);
      return { type, color: c, ...(opacity !== undefined ? { opacity } : {}), ...r, lineWidth };
    }
    if (type === 'line') {
      const x1 = integer(d.x1, `${label}[${index}].x1`, 0);
      const y1 = integer(d.y1, `${label}[${index}].y1`, 0);
      const x2 = integer(d.x2, `${label}[${index}].x2`, 0);
      const y2 = integer(d.y2, `${label}[${index}].y2`, 0);
      if (x1 > FLIPBOOK_CANVAS_WIDTH || x2 > FLIPBOOK_CANVAS_WIDTH || y1 > FLIPBOOK_CANVAS_HEIGHT || y2 > FLIPBOOK_CANVAS_HEIGHT) {
        throw new Error(`${label}[${index}] di luar kanvas.`);
      }
      const lineWidth = integer(d.lineWidth, `${label}[${index}].lineWidth`, 1);
      return { type, color: c, ...(opacity !== undefined ? { opacity } : {}), x1, y1, x2, y2, lineWidth };
    }
    if (type === 'circle') {
      const cx = integer(d.cx, `${label}[${index}].cx`, 0);
      const cy = integer(d.cy, `${label}[${index}].cy`, 0);
      const r = integer(d.r, `${label}[${index}].r`, 1);
      if (cx + r > FLIPBOOK_CANVAS_WIDTH || cy + r > FLIPBOOK_CANVAS_HEIGHT) {
        throw new Error(`${label}[${index}] di luar kanvas.`);
      }
      return { type, color: c, ...(opacity !== undefined ? { opacity } : {}), cx, cy, r };
    }
    throw new Error(`${label}[${index}].type tidak didukung.`);
  });
}

export function validateFlipbookCover(value: unknown): FlipbookCoverSpec {
  const c = record(value, 'Sampul');
  if (integer(c.version, 'Sampul version', 0) !== FLIPBOOK_COVER_SPEC_VERSION) {
    throw new Error('Versi spec sampul tidak didukung.');
  }
  const id = idValue(c.id, 'Sampul id');
  const name = nameValue(c.name, 'Sampul name');
  const canvas = record(c.canvas, `Sampul ${id} canvas`);
  if (integer(canvas.width, 'Sampul canvas.width', 1) !== FLIPBOOK_CANVAS_WIDTH || integer(canvas.height, 'Sampul canvas.height', 1) !== FLIPBOOK_CANVAS_HEIGHT) {
    throw new Error('Kanvas sampul harus 720 × 1280.');
  }
  const background = color(canvas.background, `Sampul ${id} canvas.background`);
  const win = rect(c.window, `Sampul ${id} window`);
  const ta = record(c.titleArea, `Sampul ${id} titleArea`);
  const titleRect = rect(ta, `Sampul ${id} titleArea`);
  const align = text(ta.align, `Sampul ${id} titleArea.align`);
  if (align !== 'left' && align !== 'center' && align !== 'right') {
    throw new Error(`Sampul ${id} titleArea.align tidak didukung.`);
  }
  const titleColor = color(ta.color, `Sampul ${id} titleArea.color`);
  const fontSize = integer(ta.fontSize, `Sampul ${id} titleArea.fontSize`, 24, 72);
  return {
    version: FLIPBOOK_COVER_SPEC_VERSION,
    id,
    name,
    canvas: { width: FLIPBOOK_CANVAS_WIDTH, height: FLIPBOOK_CANVAS_HEIGHT, background },
    window: win,
    titleArea: { ...titleRect, align, color: titleColor, fontSize },
    decorations: decorList(c.decorations, `Sampul ${id} decorations`),
    overlays: decorList(c.overlays, `Sampul ${id} overlays`)
  };
}

export function validateVideoBackground(value: unknown): VideoBackgroundSpec {
  const b = record(value, 'Latar video');
  if (integer(b.version, 'Latar video version', 0) !== VIDEO_BACKGROUND_SPEC_VERSION) {
    throw new Error('Versi spec latar video tidak didukung.');
  }
  const id = idValue(b.id, 'Latar video id');
  const name = nameValue(b.name, 'Latar video name');
  const motion = text(b.motion, `Latar video ${id} motion`);
  if (!VIDEO_BACKGROUND_MOTIONS.includes(motion as VideoBackgroundMotion)) {
    throw new Error(`Latar video ${id} motion tidak didukung.`);
  }
  if (!Array.isArray(b.palette) || b.palette.length < 2 || b.palette.length > 4) {
    throw new Error(`Latar video ${id} palette harus 2–4 warna.`);
  }
  const palette = b.palette.map((entry, index) => color(entry, `Latar video ${id} palette[${index}]`));
  const speed = numberValue(b.speed, `Latar video ${id} speed`);
  if (speed < 0.1 || speed > 1.5) {
    throw new Error(`Latar video ${id} speed harus 0,1–1,5.`);
  }
  const seed = b.seed === undefined ? undefined : integer(b.seed, `Latar video ${id} seed`, 0, 9999);
  return { version: VIDEO_BACKGROUND_SPEC_VERSION, id, name, motion: motion as VideoBackgroundMotion, palette, speed, ...(seed !== undefined ? { seed } : {}) };
}

function validateAll<T extends { id: string }>(values: unknown, validator: (value: unknown) => T, label: string): readonly T[] {
  if (!Array.isArray(values)) {
    throw new Error(`Katalog ${label} harus array.`);
  }
  const parsed = values.map(validator);
  if (new Set(parsed.map((entry) => entry.id)).size !== parsed.length) {
    throw new Error(`Katalog ${label} memiliki ID duplikat.`);
  }
  return parsed;
}

import coverData from './covers.json';
import backgroundData from './backgrounds.json';

export const flipbookCovers: readonly FlipbookCoverSpec[] = validateAll(coverData, validateFlipbookCover, 'sampul');
export const videoBackgrounds: readonly VideoBackgroundSpec[] = validateAll(backgroundData, validateVideoBackground, 'latar video');
