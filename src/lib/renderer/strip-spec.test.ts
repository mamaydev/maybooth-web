import { describe, expect, it } from 'vitest';

import klasik from '../designs/klasik-kertas.json';
import {
  isPhotoCount,
  resolveVariant,
  supportsPhotoCount,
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
    expect(design.variants['2']?.slots).toHaveLength(2);
    expect(design.variants['3'].slots).toHaveLength(3);
    expect(design.variants['4'].slots).toHaveLength(4);
  });

  it('menerima desain tanpa varian 2 (opsional)', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, unknown>;
    delete variants['2'];

    const parsed = validateDesign(design);

    expect(parsed.variants['2']).toBeUndefined();
    expect(parsed.variants['3'].slots).toHaveLength(3);
    expect(parsed.variants['4'].slots).toHaveLength(4);
  });

  it('menolak kunci varian di luar 2, 3, dan 4', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, unknown>;
    variants['5'] = variants['4'];

    expect(() => validateDesign(design)).toThrow(/kunci varian "5" yang tidak didukung/);
  });

  it('menolak jumlah slot varian 2 yang tidak cocok', () => {
    const design = cloneDesign();
    const variants = design.variants as Record<string, Record<string, unknown>>;
    const slots = variants['2']?.slots as unknown[];
    slots.pop();

    expect(() => validateDesign(design)).toThrow(/Varian 2 harus memiliki 2 slot, diterima 1/);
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

    expect(resolveVariant(design, 2).slots).toHaveLength(2);
    expect(resolveVariant(design, 3).slots).toHaveLength(3);
    expect(resolveVariant(design, 4).slots).toHaveLength(4);
  });

  it('menolak jumlah foto selain 2, 3, dan 4', () => {
    const design = validateDesign(klasik);

    expect(() => resolveVariant(design, 1)).toThrow(/Jumlah foto harus 2, 3, atau 4/);
    expect(() => resolveVariant(design, 5)).toThrow(/Jumlah foto harus 2, 3, atau 4/);
  });

  it('menolak varian yang tidak tersedia pada desain', () => {
    const design = validateDesign(klasik);
    const partial = {
      ...design,
      variants: { '3': design.variants['3'], '4': design.variants['4'] }
    } as StripDesign;

    expect(() => resolveVariant(partial, 2)).toThrow(/tidak mendukung 2 foto/);
    expect(supportsPhotoCount(partial, 2)).toBe(false);
    expect(supportsPhotoCount(partial, 3)).toBe(true);
  });
});

describe('isPhotoCount', () => {
  it('hanya menerima 2, 3, dan 4', () => {
    expect(isPhotoCount(2)).toBe(true);
    expect(isPhotoCount(3)).toBe(true);
    expect(isPhotoCount(4)).toBe(true);
    expect(isPhotoCount(1)).toBe(false);
    expect(isPhotoCount(5)).toBe(false);
  });
});
