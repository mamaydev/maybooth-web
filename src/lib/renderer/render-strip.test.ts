import { describe, expect, it } from 'vitest';

import offsetFixture from '../fixtures/s0-strip-offset.json';
import initialFixture from '../fixtures/s0-strip.json';
import sourceFixture from '../fixtures/s0-sources.json';
import {
  renderStrip,
  samplePixel,
  type StripSources,
  type StripSpec
} from './render-strip';

const initial = initialFixture as StripSpec;
const offset = offsetFixture as StripSpec;
const sources = sourceFixture as StripSources;

const BACKGROUND = [255, 244, 230, 255];
const FRAME_1 = [214, 69, 69, 255];
const FRAME_2 = [42, 157, 143, 255];
const FRAME_3 = [48, 86, 166, 255];

describe('renderStrip', () => {
  it('memakai dimensi dan background dari spesifikasi', () => {
    const rendered = renderStrip(initial, sources);

    expect(rendered.width).toBe(120);
    expect(rendered.height).toBe(240);
    expect(samplePixel(rendered, 0, 0)).toEqual(BACKGROUND);
    expect(samplePixel(rendered, 24, 75)).toEqual(BACKGROUND);
  });

  it('merender slot sesuai urutan array', () => {
    const rendered = renderStrip(initial, sources);

    expect(samplePixel(rendered, 24, 24)).toEqual(FRAME_1);
    expect(samplePixel(rendered, 24, 96)).toEqual(FRAME_2);
    expect(samplePixel(rendered, 24, 168)).toEqual(FRAME_3);
  });

  it('membuat varian hanya dengan mengubah data slot pertama', () => {
    const base = renderStrip(initial, sources);
    const variant = renderStrip(offset, sources);

    expect(samplePixel(base, 15, 24)).toEqual(FRAME_1);
    expect(samplePixel(variant, 15, 24)).toEqual(BACKGROUND);
    expect(samplePixel(variant, 24, 24)).toEqual(FRAME_1);
    expect(samplePixel(variant, 24, 96)).toEqual(FRAME_2);
    expect(samplePixel(variant, 24, 168)).toEqual(FRAME_3);
  });

  it('tidak bercabang berdasarkan id template', () => {
    const renamed: StripSpec = { ...initial, id: 's0-strip-renamed' };

    expect(renderStrip(renamed, sources).data).toEqual(renderStrip(initial, sources).data);
  });

  it('hanya mengubah area yang disentuh data', () => {
    const base = renderStrip(initial, sources);
    const variant = renderStrip(offset, sources);

    expect(samplePixel(variant, 0, 0)).toEqual(samplePixel(base, 0, 0));
    expect(samplePixel(variant, 119, 239)).toEqual(samplePixel(base, 119, 239));
    expect(samplePixel(variant, 110, 24)).not.toEqual(samplePixel(base, 110, 24));
    expect(samplePixel(variant, 5, 24)).toEqual(samplePixel(base, 5, 24));
  });

  it('menolak sumber warna yang tidak tersedia', () => {
    expect(() => renderStrip(initial, { 'frame-1': '#D64545' })).toThrow(
      /frame-2\) tidak memiliki warna sumber/
    );
  });

  it('menolak slot yang melewati batas kanvas', () => {
    const invalid: StripSpec = {
      ...initial,
      slots: [{ source: 'frame-1', x: 30, y: 12, width: 96, height: 56 }]
    };

    expect(() => renderStrip(invalid, sources)).toThrow(/melewati batas kanvas/);
  });

  it('menolak versi spesifikasi yang tidak dikenal', () => {
    const invalid = { ...initial, version: 2 };

    expect(() => renderStrip(invalid, sources)).toThrow(/Versi spesifikasi 2 tidak didukung/);
  });
});

describe('samplePixel', () => {
  it('menolak koordinat di luar kanvas', () => {
    const rendered = renderStrip(initial, sources);

    expect(() => samplePixel(rendered, 120, 0)).toThrow(/di luar kanvas/);
    expect(() => samplePixel(rendered, -1, 0)).toThrow(/tidak valid/);
  });
});
