import { describe, expect, it } from 'vitest';

import {
  backdropSpecs,
  filterSpecs,
  findBackdrop,
  findFilter,
  findPaper,
  paperSpecs,
  validateBackdrop,
  validateFilter,
  validatePaper
} from './looks';

describe('katalog look S3', () => {
  it('memuat 4 kertas, 8 filter, dan 12 latar unik', () => {
    expect(paperSpecs).toHaveLength(4);
    expect(filterSpecs).toHaveLength(8);
    expect(backdropSpecs).toHaveLength(12);
    expect(new Set(paperSpecs.map((paper) => paper.id)).size).toBe(4);
    expect(new Set(filterSpecs.map((filter) => filter.id)).size).toBe(8);
    expect(new Set(backdropSpecs.map((backdrop) => backdrop.id)).size).toBe(12);
  });

  it('menyediakan filter Asli dan tujuh transform', () => {
    const transforms = filterSpecs.filter((filter) => filter.id !== 'asli');

    expect(filterSpecs[0]?.id).toBe('asli');
    expect(transforms).toHaveLength(7);
    expect(filterSpecs.map((filter) => filter.id)).toEqual([
      'asli',
      'hangat',
      'dingin',
      'mono',
      'sepia',
      'kontras',
      'pudar',
      'film'
    ]);
  });

  it('mempertahankan alpha pada semua filter', () => {
    for (const filter of filterSpecs) {
      expect(filter.matrix.slice(15, 20), filter.id).toEqual([0, 0, 0, 1, 0]);
    }
  });

  it('mencari look berdasarkan id', () => {
    expect(findPaper('kertas-krem')?.name).toBe('Kertas Krem');
    expect(findFilter('mono')?.name).toBe('Mono');
    expect(findBackdrop('latar-bata')?.name).toBe('Dinding Bata');
    expect(findPaper('tidak-ada')).toBeUndefined();
  });
});

describe('validasi kertas', () => {
  it('menolak warna selain heksadesimal enam digit', () => {
    expect(() =>
      validatePaper({ version: 1, id: 'kertas-x', name: 'X', color: 'putih' })
    ).toThrow(/heksadesimal enam digit/);
  });

  it('menolak versi yang tidak didukung', () => {
    expect(() =>
      validatePaper({ version: 2, id: 'kertas-x', name: 'X', color: '#FFFFFF' })
    ).toThrow(/versi 1/);
  });
});

describe('validasi filter', () => {
  const valid = {
    version: 1,
    id: 'uji',
    name: 'Uji',
    matrix: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]
  };

  it('menerima matriks 20 angka dengan alpha tetap', () => {
    expect(validateFilter(valid).matrix).toHaveLength(20);
  });

  it('menolak jumlah matriks selain 20', () => {
    expect(() => validateFilter({ ...valid, matrix: [1, 0, 0] })).toThrow(
      /harus berisi 20 angka/
    );
  });

  it('menolak nilai non-finite', () => {
    const matrix = [...valid.matrix];
    matrix[0] = Number.NaN;

    expect(() => validateFilter({ ...valid, matrix })).toThrow(/angka terbatas/);
  });

  it('menolak filter yang mengubah alpha', () => {
    const matrix = [...valid.matrix];
    matrix[18] = 0.5;

    expect(() => validateFilter({ ...valid, matrix })).toThrow(
      /mempertahankan alpha/
    );
  });
});

describe('validasi latar', () => {
  it('menerima gradien dengan dua warna dan sudut', () => {
    const backdrop = validateBackdrop({
      version: 1,
      id: 'uji-gradien',
      name: 'Uji Gradien',
      kind: 'gradient',
      colors: ['#FFFFFF', '#000000'],
      angle: 90
    });

    expect(backdrop.kind).toBe('gradient');
    expect(backdrop.angle).toBe(90);
  });

  it('menerima pattern dengan skala bilangan bulat', () => {
    const backdrop = validateBackdrop({
      version: 1,
      id: 'uji-pattern',
      name: 'Uji Pattern',
      kind: 'pattern',
      colors: ['#FFFFFF', '#000000'],
      pattern: 'linen',
      scale: 16
    });

    expect(backdrop.pattern).toBe('linen');
  });

  it('menolak kind yang tidak dikenal', () => {
    expect(() =>
      validateBackdrop({
        version: 1,
        id: 'uji',
        name: 'Uji',
        kind: 'image',
        colors: ['#FFFFFF', '#000000']
      })
    ).toThrow(/kind "image" tidak didukung/);
  });

  it('menolak pattern yang tidak dikenal', () => {
    expect(() =>
      validateBackdrop({
        version: 1,
        id: 'uji',
        name: 'Uji',
        kind: 'pattern',
        colors: ['#FFFFFF', '#000000'],
        pattern: 'marmer',
        scale: 16
      })
    ).toThrow(/pattern "marmer" tidak didukung/);
  });

  it('menolak skala di luar 4–256', () => {
    expect(() =>
      validateBackdrop({
        version: 1,
        id: 'uji',
        name: 'Uji',
        kind: 'pattern',
        colors: ['#FFFFFF', '#000000'],
        pattern: 'brick',
        scale: 2
      })
    ).toThrow(/bilangan bulat 4–256/);
  });
});
