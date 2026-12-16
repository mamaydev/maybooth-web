import { describe, expect, it } from 'vitest';

import klasik from '../designs/klasik-kertas.json';
import {
  isPhotoCount,
  resolveVariant,
  validateDesign,
  type StripDesign
} from './strip-spec';

function cloneDesign(): Record<string, unknown> {
  return structuredClone(klasik) as Record<string, unknown>;
}

describe('validateDesign', () => {
  it('menerima spec katalog yang valid', () => {
    const design = validateDesign(klasik);

    expect(design.id).toBe('klasik-kertas');
    expect(design.variants['3'].slots).toHaveLength(3);
    expect(design.variants['4'].slots).toHaveLength(4);
  });

  it('menolak versi selain 2', () => {
    const design = cloneDesign();
    design.version = 1;

    expect(() => validateDesign(design)).toThrow(/Versi spesifikasi 1 tidak didukung/);
  });

  it('menolak desain tanpa varian 4', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, unknown>;
    delete variants['4'];

    expect(() => validateDesign(design)).toThrow(/harus memiliki varian 3 dan 4/);
  });

  it('menolak jumlah slot yang tidak cocok dengan varian', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, Record<string, unknown>>;
    const slots = variants['4']?.slots as unknown[];
    slots.pop();

    expect(() => validateDesign(design)).toThrow(/harus memiliki 4 slot, diterima 3/);
  });

  it('menolak slot yang melewati kanvas', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, Record<string, unknown>>;
    const slots = variants['4']?.slots as Array<Record<string, unknown>>;
    if (slots[0]) {
      slots[0].width = 900;
    }

    expect(() => validateDesign(design)).toThrow(/melewati batas kanvas/);
  });

  it('menolak source slot yang tidak berurutan', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, Record<string, unknown>>;
    const slots = variants['4']?.slots as Array<Record<string, unknown>>;
    if (slots[1]) {
      slots[1].source = 'frame-9';
    }

    expect(() => validateDesign(design)).toThrow(/harus memakai source "frame-2"/);
  });

  it('menolak warna yang bukan heksadesimal enam digit', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, Record<string, unknown>>;
    const canvas = variants['4']?.canvas as Record<string, unknown>;
    canvas.background = 'krem';

    expect(() => validateDesign(design)).toThrow(/warna heksadesimal enam digit/);
  });

  it('menolak tipe dekorasi yang tidak dikenal', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, Record<string, unknown>>;
    const decorations = variants['4']?.decorations as Array<Record<string, unknown>>;
    decorations.push({ type: 'gradient', color: '#FFFFFF' });

    expect(() => validateDesign(design)).toThrow(/tipe dekorasi "gradient"/);
  });

  it('menolak kanvas yang bukan 900 x 2700', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, Record<string, unknown>>;
    const canvas = variants['4']?.canvas as Record<string, unknown>;
    canvas.width = 600;

    expect(() => validateDesign(design)).toThrow(/harus memakai kanvas 900 × 2700/);
  });
});

describe('resolveVariant', () => {
  it('mengembalikan varian sesuai jumlah foto', () => {
    const design = validateDesign(klasik);

    expect(resolveVariant(design, 3).slots).toHaveLength(3);
    expect(resolveVariant(design, 4).slots).toHaveLength(4);
  });

  it('menolak jumlah foto selain 3 dan 4', () => {
    const design = validateDesign(klasik);

    expect(() => resolveVariant(design, 2)).toThrow(/Jumlah foto harus 3 atau 4/);
    expect(() => resolveVariant(design, 5)).toThrow(/Jumlah foto harus 3 atau 4/);
  });

  it('menolak varian yang tidak tersedia pada desain', () => {
    const design = validateDesign(klasik);
    const partial = {
      ...design,
      variants: { '3': design.variants['3'] }
    } as StripDesign;

    expect(() => resolveVariant(partial, 4)).toThrow(/tidak mendukung 4 foto/);
  });
});

describe('isPhotoCount', () => {
  it('hanya menerima 3 dan 4', () => {
    expect(isPhotoCount(3)).toBe(true);
    expect(isPhotoCount(4)).toBe(true);
    expect(isPhotoCount(2)).toBe(false);
    expect(isPhotoCount(5)).toBe(false);
  });
});
