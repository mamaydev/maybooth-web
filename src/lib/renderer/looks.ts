/**
 * Katalog look Sprint 3: warna kertas, filter, dan latar.
 *
 * Semua entri divalidasi saat modul dimuat. Renderer tidak mengenal ID; ia
 * hanya menerima nilai yang sudah bertipe dari katalog ini.
 */

export const LOOK_SPEC_VERSION = 1;

const ID_PATTERN = /^[a-z0-9-]+$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export interface PaperSpec {
  version: number;
  id: string;
  name: string;
  color: string;
}

export interface FilterSpec {
  version: number;
  id: string;
  name: string;
  /** Matriks 4 × 5 baris-mayor: R, G, B, A, offset untuk tiap kanal. */
  matrix: readonly number[];
}

export type BackdropPattern = 'wood' | 'linen' | 'brick';

export interface BackdropSpec {
  version: number;
  id: string;
  name: string;
  kind: 'gradient' | 'pattern';
  colors: readonly [string, string];
  angle?: number;
  pattern?: BackdropPattern;
  scale?: number;
}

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

function readNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} harus berupa angka terbatas.`);
  }
  return value;
}

function readColor(value: unknown, label: string): string {
  const color = readString(value, label);
  if (!HEX_COLOR.test(color)) {
    throw new Error(`${label} harus warna heksadesimal enam digit, diterima "${color}".`);
  }
  return color;
}

function readId(value: unknown, label: string): string {
  const id = readString(value, label);
  if (!ID_PATTERN.test(id)) {
    throw new Error(`${label} "${id}" harus memakai huruf kecil, angka, dan tanda hubung.`);
  }
  return id;
}

function readName(value: unknown, label: string, max = 40): string {
  const name = readString(value, label);
  if (name.length > max) {
    throw new Error(`${label} maksimal ${max} karakter, diterima ${name.length}.`);
  }
  return name;
}

function readVersion(value: unknown, label: string): number {
  const version = readNumber(value, label);
  if (!Number.isInteger(version) || version !== LOOK_SPEC_VERSION) {
    throw new Error(
      `${label} ${version} tidak didukung; gunakan versi ${LOOK_SPEC_VERSION}.`
    );
  }
  return version;
}

export function validatePaper(value: unknown): PaperSpec {
  const paper = readRecord(value, 'Kertas');
  return {
    version: readVersion(paper.version, 'Kertas version'),
    id: readId(paper.id, 'Kertas id'),
    name: readName(paper.name, 'Kertas name'),
    color: readColor(paper.color, 'Kertas color')
  };
}

export function validateFilter(value: unknown): FilterSpec {
  const filter = readRecord(value, 'Filter');
  const version = readVersion(filter.version, 'Filter version');
  const id = readId(filter.id, 'Filter id');
  const name = readName(filter.name, 'Filter name');

  if (!Array.isArray(filter.matrix)) {
    throw new Error(`Filter ${id} matrix harus berupa array.`);
  }
  if (filter.matrix.length !== 20) {
    throw new Error(
      `Filter ${id} matrix harus berisi 20 angka, diterima ${filter.matrix.length}.`
    );
  }
  const matrix = filter.matrix.map((entry, index) => {
    const number = readNumber(entry, `Filter ${id} matrix[${index}]`);
    const isOffset = index % 5 === 4;
    const min = isOffset ? -255 : -4;
    const max = isOffset ? 255 : 4;
    if (number < min || number > max) {
      throw new Error(
        `Filter ${id} matrix[${index}] harus berada di antara ${min} dan ${max}, diterima ${number}.`
      );
    }
    return number;
  });

  const alphaRow = matrix.slice(15, 20);
  const expectedAlpha = [0, 0, 0, 1, 0];
  if (alphaRow.some((value, index) => Math.abs(value - expectedAlpha[index]!) > 1e-9)) {
    throw new Error(
      `Filter ${id} harus mempertahankan alpha dengan baris [0, 0, 0, 1, 0].`
    );
  }

  return { version, id, name, matrix };
}

export function validateBackdrop(value: unknown): BackdropSpec {
  const backdrop = readRecord(value, 'Latar');
  const version = readVersion(backdrop.version, 'Latar version');
  const id = readId(backdrop.id, 'Latar id');
  const name = readName(backdrop.name, 'Latar name');
  const kind = readString(backdrop.kind, `Latar ${id} kind`);

  if (!Array.isArray(backdrop.colors) || backdrop.colors.length !== 2) {
    throw new Error(`Latar ${id} colors harus berisi dua warna.`);
  }
  const colors = [
    readColor(backdrop.colors[0], `Latar ${id} colors[0]`),
    readColor(backdrop.colors[1], `Latar ${id} colors[1]`)
  ] as const;

  if (kind === 'gradient') {
    const angle = readNumber(backdrop.angle, `Latar ${id} angle`);
    if (angle < 0 || angle > 360) {
      throw new Error(`Latar ${id} angle harus berada di antara 0 dan 360.`);
    }
    return { version, id, name, kind, colors, angle };
  }

  if (kind === 'pattern') {
    const pattern = readString(backdrop.pattern, `Latar ${id} pattern`);
    if (pattern !== 'wood' && pattern !== 'linen' && pattern !== 'brick') {
      throw new Error(`Latar ${id} pattern "${pattern}" tidak didukung.`);
    }
    const scale = readNumber(backdrop.scale, `Latar ${id} scale`);
    if (!Number.isInteger(scale) || scale < 4 || scale > 256) {
      throw new Error(`Latar ${id} scale harus bilangan bulat 4–256, diterima ${scale}.`);
    }
    return { version, id, name, kind, colors, pattern, scale };
  }

  throw new Error(`Latar ${id} kind "${kind}" tidak didukung.`);
}

function validateAll<T>(
  values: readonly unknown[],
  validator: (value: unknown) => T,
  label: string
): readonly T[] {
  const parsed = values.map(validator);
  const ids = new Set(parsed.map((entry) => (entry as { id: string }).id));
  if (ids.size !== parsed.length) {
    throw new Error(`Katalog ${label} memiliki ID duplikat.`);
  }
  return parsed;
}

export const paperSpecs: readonly PaperSpec[] = validateAll(
  [
    { version: 1, id: 'kertas-putih', name: 'Kertas Putih', color: '#FFFFFF' },
    { version: 1, id: 'kertas-krem', name: 'Kertas Krem', color: '#F4EBDD' },
    { version: 1, id: 'kertas-abu', name: 'Kertas Abu', color: '#D9D9D6' },
    { version: 1, id: 'kertas-malam', name: 'Kertas Malam', color: '#1C1C1E' }
  ] satisfies PaperSpec[],
  validatePaper,
  'kertas'
);

export const filterSpecs: readonly FilterSpec[] = validateAll(
  [
    {
      version: 1,
      id: 'asli',
      name: 'Asli',
      matrix: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]
    },
    {
      version: 1,
      id: 'hangat',
      name: 'Hangat',
      matrix: [1.06, 0, 0, 0, 6, 0, 1.01, 0, 0, 2, 0, 0, 0.94, 0, -4, 0, 0, 0, 1, 0]
    },
    {
      version: 1,
      id: 'dingin',
      name: 'Dingin',
      matrix: [0.94, 0, 0, 0, -4, 0, 0.99, 0, 0, 0, 0, 0, 1.08, 0, 6, 0, 0, 0, 1, 0]
    },
    {
      version: 1,
      id: 'mono',
      name: 'Mono',
      matrix: [
        0.2126, 0.7152, 0.0722, 0, 0,
        0.2126, 0.7152, 0.0722, 0, 0,
        0.2126, 0.7152, 0.0722, 0, 0,
        0, 0, 0, 1, 0
      ]
    },
    {
      version: 1,
      id: 'sepia',
      name: 'Sepia',
      matrix: [
        0.393, 0.769, 0.189, 0, 0,
        0.349, 0.686, 0.168, 0, 0,
        0.272, 0.534, 0.131, 0, 0,
        0, 0, 0, 1, 0
      ]
    },
    {
      version: 1,
      id: 'kontras',
      name: 'Kontras',
      matrix: [
        1.18, 0, 0, 0, -23.04,
        0, 1.18, 0, 0, -23.04,
        0, 0, 1.18, 0, -23.04,
        0, 0, 0, 1, 0
      ]
    },
    {
      version: 1,
      id: 'pudar',
      name: 'Pudar',
      matrix: [
        0.687402, 0.193104, 0.019494, 0, 12.8,
        0.057402, 0.823104, 0.019494, 0, 12.8,
        0.057402, 0.193104, 0.649494, 0, 12.8,
        0, 0, 0, 1, 0
      ]
    },
    {
      version: 1,
      id: 'film',
      name: 'Film',
      matrix: [
        1.05, 0, 0, 0, -5,
        0, 1.03, 0, 0, -2,
        0, 0, 1.08, 0, 4,
        0, 0, 0, 1, 0
      ]
    }
  ] satisfies FilterSpec[],
  validateFilter,
  'filter'
);

export const backdropSpecs: readonly BackdropSpec[] = validateAll(
  [
    {
      version: 1,
      id: 'latar-krem',
      name: 'Studio Krem',
      kind: 'gradient',
      colors: ['#F7EFE2', '#D9C7B8'],
      angle: 90
    },
    {
      version: 1,
      id: 'latar-hijau',
      name: 'Studio Hijau',
      kind: 'gradient',
      colors: ['#DCE8D5', '#8FA98F'],
      angle: 90
    },
    {
      version: 1,
      id: 'latar-biru',
      name: 'Studio Biru',
      kind: 'gradient',
      colors: ['#DCE6F2', '#7F97B2'],
      angle: 90
    },
    {
      version: 1,
      id: 'latar-rose',
      name: 'Studio Rose',
      kind: 'gradient',
      colors: ['#F6E1E4', '#C99AA4'],
      angle: 90
    },
    {
      version: 1,
      id: 'latar-abu',
      name: 'Studio Abu',
      kind: 'gradient',
      colors: ['#EDEDEA', '#B8B8B4'],
      angle: 90
    },
    {
      version: 1,
      id: 'latar-gelap',
      name: 'Studio Gelap',
      kind: 'gradient',
      colors: ['#4A4A4A', '#161616'],
      angle: 90
    },
    {
      version: 1,
      id: 'latar-kayu-terang',
      name: 'Kayu Terang',
      kind: 'pattern',
      colors: ['#D8B98C', '#B98D5E'],
      pattern: 'wood',
      scale: 64
    },
    {
      version: 1,
      id: 'latar-kayu-gelap',
      name: 'Kayu Gelap',
      kind: 'pattern',
      colors: ['#6B4A32', '#3E2A1C'],
      pattern: 'wood',
      scale: 64
    },
    {
      version: 1,
      id: 'latar-linen',
      name: 'Kain Linen',
      kind: 'pattern',
      colors: ['#EFE7D8', '#D8CCB8'],
      pattern: 'linen',
      scale: 16
    },
    {
      version: 1,
      id: 'latar-bata',
      name: 'Dinding Bata',
      kind: 'pattern',
      colors: ['#E3D3C3', '#B56A53'],
      pattern: 'brick',
      scale: 48
    },
    {
      version: 1,
      id: 'latar-senja',
      name: 'Tirai Senja',
      kind: 'gradient',
      colors: ['#F6C28B', '#6B4E71'],
      angle: 135
    },
    {
      version: 1,
      id: 'latar-langit',
      name: 'Langit Lembut',
      kind: 'gradient',
      colors: ['#E6F2FA', '#A9C9E6'],
      angle: 90
    }
  ] satisfies BackdropSpec[],
  validateBackdrop,
  'latar'
);

export function findPaper(id: string): PaperSpec | undefined {
  return paperSpecs.find((paper) => paper.id === id);
}

export function findFilter(id: string): FilterSpec | undefined {
  return filterSpecs.find((filter) => filter.id === id);
}

export function findBackdrop(id: string): BackdropSpec | undefined {
  return backdropSpecs.find((backdrop) => backdrop.id === id);
}
