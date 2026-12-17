import { describe, expect, it } from 'vitest';

import extraDesign from '../../../tests/fixtures/design-extra.json';
import { validateDesign } from '../renderer/strip-spec';
import { findDesign, stripDesigns } from './index';

describe('katalog desain S3–S7', () => {
  it('memuat 16 desain unik', () => {
    expect(stripDesigns).toHaveLength(16);
    expect(new Set(stripDesigns.map((design) => design.id)).size).toBe(16);
    expect(stripDesigns.map((design) => design.id)).toEqual(
      expect.arrayContaining(['album-linen', 'jendela-pagi', 'malam-bintang', 'karnaval-kertas'])
    );
  });

  it('menyediakan varian 3 dan 4 dengan jumlah slot yang tepat', () => {
    for (const design of stripDesigns) {
      expect(design.variants['3'].slots, design.id).toHaveLength(3);
      expect(design.variants['4'].slots, design.id).toHaveLength(4);
    }
  });

  it('menyediakan varian 2 opsional pada minimal empat desain', () => {
    const withVariant2 = stripDesigns.filter((design) => design.variants['2']);

    expect(withVariant2.map((design) => design.id)).toEqual(
      expect.arrayContaining(['klasik-kertas', 'film-perak', 'polaroid-mini', 'kolase-kisi'])
    );
    expect(withVariant2.length).toBeGreaterThanOrEqual(4);
    for (const design of withVariant2) {
      expect(design.variants['2']?.slots, design.id).toHaveLength(2);
    }
  });

  it('menandai enam desain S3 dan empat desain S7 sebagai baru', () => {
    const newDesigns = stripDesigns.filter((design) => design.isNew);

    expect(newDesigns.map((design) => design.id)).toEqual([
      'studio-hijau',
      'sudut-krem',
      'bingkai-daun',
      'pita-senja',
      'kisi-biru',
      'arsip-kota',
      'album-linen',
      'jendela-pagi',
      'malam-bintang',
      'karnaval-kertas'
    ]);
  });

  it('mencari desain berdasarkan id', () => {
    expect(findDesign('klasik-kertas')?.name).toBe('Klasik Kertas');
    expect(findDesign('bingkai-daun')?.name).toBe('Bingkai Daun');
    expect(findDesign('tidak-ada')).toBeUndefined();
  });

  it('menerima desain tambahan hanya dari spec', () => {
    const design = validateDesign(extraDesign);
    const names = new Set([...stripDesigns.map((item) => item.name), design.name]);

    expect(design.id).toBe('uji-ekstra');
    expect(design.variants['3'].slots).toHaveLength(3);
    expect(design.variants['4'].slots).toHaveLength(4);
    expect(names.size).toBe(17);
  });
});
