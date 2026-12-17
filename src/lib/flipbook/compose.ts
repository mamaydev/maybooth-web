import type { FilterSpec } from '../renderer/looks';
import {
  FLIPBOOK_CANVAS_WIDTH,
  type FlipbookCoverSpec,
  type FlipbookDecor,
  type VideoBackgroundSpec
} from './spec';

export interface ComposeOptions {
  cover: FlipbookCoverSpec;
  background: VideoBackgroundSpec;
  filter: FilterSpec;
  title: string;
  timeSec: number;
  width: number;
  height: number;
  camera?: CanvasImageSource | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hash01(seed: number, index: number): number {
  const x = Math.sin(seed * 127.1 + index * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Konteks Canvas 2D tidak tersedia.');
  }
  return ctx;
}

function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  const s = source as {
    naturalWidth?: number;
    naturalHeight?: number;
    videoWidth?: number;
    videoHeight?: number;
    width?: number;
    height?: number;
  };
  return {
    width: s.naturalWidth ?? s.videoWidth ?? s.width ?? 0,
    height: s.naturalHeight ?? s.videoHeight ?? s.height ?? 0
  };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  bg: VideoBackgroundSpec,
  t: number,
  width: number,
  height: number
): void {
  const p = bg.palette;
  const c0 = p[0] ?? '#000000';
  const c1 = p[1] ?? c0;
  const c2 = p[2] ?? c1;
  const phase = t * bg.speed;
  const seed = bg.seed ?? 1;

  if (bg.motion === 'wave-bands') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, c0);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    for (let band = 0; band < 5; band += 1) {
      ctx.beginPath();
      const base = height * (0.55 + band * 0.09);
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += Math.max(8, width / 40)) {
        const y = base + Math.sin((x / width) * Math.PI * 4 + phase * 2 + band) * height * 0.045;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = band % 2 === 0 ? c1 : c2;
      ctx.globalAlpha = 0.32 + band * 0.09;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (bg.motion === 'bokeh') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, c0);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 14; i += 1) {
      const x = hash01(seed, i) * width;
      const baseY = hash01(seed, i + 50) * height;
      const y = baseY + Math.sin(phase * 1.4 + i) * height * 0.035;
      const r = width * (0.035 + hash01(seed, i + 100) * 0.07);
      ctx.globalAlpha = 0.25 + 0.25 * Math.abs(Math.sin(phase + i * 0.9));
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (bg.motion === 'cloud-drift') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, c0);
    grad.addColorStop(1, c1);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 8; i += 1) {
      const span = width * 1.4;
      const x = ((hash01(seed, i) * span + phase * width * 0.12 * (i % 2 === 0 ? 1 : -1)) % span + span) % span - width * 0.2;
      const y = height * (0.1 + hash01(seed, i + 40) * 0.8);
      const rx = width * (0.12 + hash01(seed, i + 80) * 0.12);
      const ry = rx * 0.42;
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = i % 3 === 0 ? c2 : c1;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (bg.motion === 'twinkle') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 42; i += 1) {
      const x = hash01(seed, i) * width;
      const y = hash01(seed, i + 100) * height;
      const r = Math.max(1, width * (0.004 + hash01(seed, i + 200) * 0.008));
      ctx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(phase * 1.7 + i * 1.3));
      ctx.fillStyle = i % 4 === 0 ? c2 : c1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (bg.motion === 'moving-stripes') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, width, height);
    const stripe = width * 0.16;
    const offset = ((phase * width * 0.18) % (stripe * 2) + stripe * 2) % (stripe * 2);
    for (let i = -4; i < 16; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.globalAlpha = 0.55;
      ctx.save();
      ctx.translate(i * stripe * 2 + offset, 0);
      ctx.transform(1, 0, -0.45, 1, 0, 0);
      ctx.fillRect(0, -height * 0.2, stripe, height * 1.6);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    return;
  }

  const grad = ctx.createLinearGradient(
    width * (0.5 + Math.sin(phase * 0.6) * 0.5),
    0,
    width * (0.5 - Math.sin(phase * 0.6) * 0.5),
    height
  );
  grad.addColorStop(0, c0);
  grad.addColorStop(0.5, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = c1;
  for (let i = 0; i < 4; i += 1) {
    const x = width * (0.2 + i * 0.22) + Math.sin(phase + i) * width * 0.06;
    const y = height * (0.35 + (i % 2) * 0.3) + Math.cos(phase * 0.8 + i) * height * 0.05;
    ctx.beginPath();
    ctx.ellipse(x, y, width * 0.28, height * 0.14, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function applyFilter(
  source: HTMLCanvasElement,
  filter: FilterSpec
): HTMLCanvasElement {
  const matrix = filter.matrix;
  const identity = matrix.every((value, index) => {
    const expected = index === 0 || index === 6 || index === 12 || index === 18 ? 1 : 0;
    return Math.abs(value - expected) < 1e-9;
  });
  if (identity) {
    return source;
  }
  const ctx = context2d(source);
  const image = ctx.getImageData(0, 0, source.width, source.height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const a = data[i + 3] ?? 255;
    const nr = matrix[0]! * r + matrix[1]! * g + matrix[2]! * b + matrix[3]! * a + matrix[4]!;
    const ng = matrix[5]! * r + matrix[6]! * g + matrix[7]! * b + matrix[8]! * a + matrix[9]!;
    const nb = matrix[10]! * r + matrix[11]! * g + matrix[12]! * b + matrix[13]! * a + matrix[14]!;
    const na = matrix[15]! * r + matrix[16]! * g + matrix[17]! * b + matrix[18]! * a + matrix[19]!;
    data[i] = clamp(nr, 0, 255);
    data[i + 1] = clamp(ng, 0, 255);
    data[i + 2] = clamp(nb, 0, 255);
    data[i + 3] = clamp(na, 0, 255);
  }
  ctx.putImageData(image, 0, 0);
  return source;
}

function drawCamera(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  cover: FlipbookCoverSpec,
  filter: FilterSpec,
  scale: number
): void {
  const size = sourceSize(source);
  if (size.width <= 0 || size.height <= 0) {
    return;
  }
  const w = Math.max(1, Math.round(cover.window.width * scale));
  const h = Math.max(1, Math.round(cover.window.height * scale));
  const temp = document.createElement('canvas');
  temp.width = w;
  temp.height = h;
  const tctx = context2d(temp);
  const fit = Math.max(w / size.width, h / size.height);
  const dw = size.width * fit;
  const dh = size.height * fit;
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
  const filtered = applyFilter(temp, filter);
  ctx.drawImage(
    filtered,
    Math.round(cover.window.x * scale),
    Math.round(cover.window.y * scale),
    w,
    h
  );
}

function drawDecor(ctx: CanvasRenderingContext2D, d: FlipbookDecor, scale: number): void {
  ctx.save();
  ctx.globalAlpha = d.opacity ?? 1;
  ctx.fillStyle = d.color;
  ctx.strokeStyle = d.color;
  if (d.type === 'rect') {
    ctx.fillRect((d.x ?? 0) * scale, (d.y ?? 0) * scale, (d.width ?? 0) * scale, (d.height ?? 0) * scale);
  } else if (d.type === 'stroke') {
    ctx.lineWidth = (d.lineWidth ?? 1) * scale;
    ctx.strokeRect((d.x ?? 0) * scale, (d.y ?? 0) * scale, (d.width ?? 0) * scale, (d.height ?? 0) * scale);
  } else if (d.type === 'line') {
    ctx.lineWidth = (d.lineWidth ?? 1) * scale;
    ctx.beginPath();
    ctx.moveTo((d.x1 ?? 0) * scale, (d.y1 ?? 0) * scale);
    ctx.lineTo((d.x2 ?? 0) * scale, (d.y2 ?? 0) * scale);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc((d.cx ?? 0) * scale, (d.cy ?? 0) * scale, (d.r ?? 0) * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function wrapTitleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (text === '') {
    return [];
  }
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current === '' ? word : `${current} ${word}`;
    if (ctx.measureText(candidate).width <= maxWidth || current === '') {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current !== '') {
    lines.push(current);
  }
  return lines.slice(0, 2);
}

function drawTitle(
  ctx: CanvasRenderingContext2D,
  cover: FlipbookCoverSpec,
  title: string,
  scale: number
): void {
  const textValue = title.trim();
  if (textValue === '') {
    return;
  }
  const area = cover.titleArea;
  const w = area.width * scale;
  const h = area.height * scale;
  const x = area.x * scale;
  const y = area.y * scale;
  ctx.save();
  ctx.fillStyle = area.color;
  ctx.textAlign = area.align === 'left' ? 'left' : area.align === 'right' ? 'right' : 'center';
  ctx.textBaseline = 'middle';
  let chosenSize = 24;
  let chosenLines: string[] = [];
  for (let candidate = area.fontSize; candidate >= 24; candidate -= 2) {
    const px = Math.max(12, candidate * scale);
    ctx.font = `700 ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    const candidateLines = wrapTitleLines(ctx, textValue, w);
    const joined = candidateLines.join(' ');
    const fitsLines = candidateLines.length <= 2 && joined === textValue;
    const lineHeight = px * 1.2;
    if (fitsLines && lineHeight * candidateLines.length <= h && candidateLines.every((line) => ctx.measureText(line).width <= w)) {
      chosenSize = candidate;
      chosenLines = candidateLines;
      break;
    }
  }
  if (chosenLines.length === 0) {
    chosenSize = 24;
    ctx.font = `700 ${Math.max(12, chosenSize * scale)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    chosenLines = wrapTitleLines(ctx, textValue, w);
  }
  const px = Math.max(12, chosenSize * scale);
  ctx.font = `700 ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const lineHeight = px * 1.2;
  const totalHeight = lineHeight * chosenLines.length;
  const tx = area.align === 'left' ? x : area.align === 'right' ? x + w : x + w / 2;
  chosenLines.forEach((line, index) => {
    const ty = y + h / 2 - totalHeight / 2 + lineHeight * (index + 0.5);
    ctx.fillText(line, tx, ty);
  });
  ctx.restore();
}

/** Menggambar satu frame komposisi flipbook ke konteks 2D. */
export function drawFlipbookFrame(
  ctx: CanvasRenderingContext2D,
  options: ComposeOptions
): void {
  const { cover, background, filter, title, timeSec, width, height, camera } = options;
  const scale = width / FLIPBOOK_CANVAS_WIDTH;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = cover.canvas.background;
  ctx.fillRect(0, 0, width, height);
  drawBackground(ctx, background, timeSec, width, height);
  if (camera) {
    drawCamera(ctx, camera, cover, filter, scale);
  } else {
    ctx.fillStyle = '#EFEAE1';
    ctx.fillRect(cover.window.x * scale, cover.window.y * scale, cover.window.width * scale, cover.window.height * scale);
  }
  for (const d of cover.decorations) {
    drawDecor(ctx, d, scale);
  }
  for (const d of cover.overlays) {
    drawDecor(ctx, d, scale);
  }
  drawTitle(ctx, cover, title, scale);
  ctx.restore();
}

export function createCompositionCanvas(
  width: number,
  height: number,
  options: Omit<ComposeOptions, 'width' | 'height'>
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = context2d(canvas);
  drawFlipbookFrame(ctx, { ...options, width, height });
  return canvas;
}

export { context2d as flipbookContext2d };
