/**
 * Renderer strip Sprint 0.
 *
 * Renderer membaca seluruh geometri dan warna dari spesifikasi. Tidak ada
 * cabang algoritme berdasarkan `id`; varian dibuat dengan mengubah data.
 * Hasil berupa buffer RGBA agar dapat diuji piksel tanpa DOM dan digambar ke
 * HTML Canvas oleh komponen.
 */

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
}

export interface StripSpec {
  version: number;
  id: string;
  canvas: StripCanvas;
  slots: StripSlot[];
}

export type StripSources = Readonly<Record<string, string>>;

export interface RenderedStrip {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type RgbaPixel = [number, number, number, number];

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function parseHexColor(value: string, label: string): [number, number, number] {
  if (!HEX_COLOR.test(value)) {
    throw new Error(`${label} harus berupa warna heksadesimal enam digit, diterima "${value}".`);
  }
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16)
  ];
}

function assertPositiveInteger(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} harus bilangan bulat positif, diterima ${value}.`);
  }
}

function assertInteger(value: number, label: string): void {
  if (!Number.isInteger(value)) {
    throw new Error(`${label} harus bilangan bulat, diterima ${value}.`);
  }
}

export function renderStrip(spec: StripSpec, sources: StripSources): RenderedStrip {
  if (spec.version !== 1) {
    throw new Error(`Versi spesifikasi ${spec.version} tidak didukung.`);
  }

  const { width, height } = spec.canvas;
  assertPositiveInteger(width, 'Lebar kanvas');
  assertPositiveInteger(height, 'Tinggi kanvas');

  const [backgroundRed, backgroundGreen, backgroundBlue] = parseHexColor(
    spec.canvas.background,
    'Warna background'
  );

  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = backgroundRed;
    data[offset + 1] = backgroundGreen;
    data[offset + 2] = backgroundBlue;
    data[offset + 3] = 255;
  }

  for (const [index, slot] of spec.slots.entries()) {
    const label = `Slot ${index} (${slot.source})`;
    assertInteger(slot.x, `${label} x`);
    assertInteger(slot.y, `${label} y`);
    assertPositiveInteger(slot.width, `${label} width`);
    assertPositiveInteger(slot.height, `${label} height`);

    if (slot.x < 0 || slot.y < 0) {
      throw new Error(`${label} tidak boleh berada di luar kanvas.`);
    }
    if (slot.x + slot.width > width || slot.y + slot.height > height) {
      throw new Error(`${label} melewati batas kanvas ${width} × ${height}.`);
    }

    const sourceColor = sources[slot.source];
    if (sourceColor === undefined) {
      throw new Error(`${label} tidak memiliki warna sumber.`);
    }
    const [red, green, blue] = parseHexColor(sourceColor, `Warna sumber ${slot.source}`);

    for (let y = slot.y; y < slot.y + slot.height; y += 1) {
      let offset = (y * width + slot.x) * 4;
      for (let x = 0; x < slot.width; x += 1) {
        data[offset] = red;
        data[offset + 1] = green;
        data[offset + 2] = blue;
        data[offset + 3] = 255;
        offset += 4;
      }
    }
  }

  return { width, height, data };
}

export function samplePixel(rendered: RenderedStrip, x: number, y: number): RgbaPixel {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) {
    throw new Error(`Koordinat piksel tidak valid: (${x}, ${y}).`);
  }
  if (x >= rendered.width || y >= rendered.height) {
    throw new Error(`Koordinat piksel (${x}, ${y}) berada di luar kanvas.`);
  }
  const offset = (y * rendered.width + x) * 4;
  return [
    rendered.data[offset] ?? 0,
    rendered.data[offset + 1] ?? 0,
    rendered.data[offset + 2] ?? 0,
    rendered.data[offset + 3] ?? 0
  ];
}
