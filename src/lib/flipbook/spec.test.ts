import { describe, expect, it } from 'vitest';

import { builtinCatalog } from '../catalog/builtin';
import {
  FLIPBOOK_GIF_DELAY_MS,
  FLIPBOOK_GIF_FRAMES,
  FLIPBOOK_GIF_TOTAL_MS,
  FLIPBOOK_VIDEO_DURATION_MS,
  flipbookCovers,
  validateFlipbookCover,
  validateVideoBackground,
  videoBackgrounds
} from './spec';

describe('katalog flipbook S7', () => {
  it('memuat 8 sampul dan 6 latar video unik', () => {
    expect(flipbookCovers).toHaveLength(8);
    expect(videoBackgrounds).toHaveLength(6);
    expect(new Set(flipbookCovers.map((cover) => cover.id)).size).toBe(8);
    expect(new Set(videoBackgrounds.map((bg) => bg.id)).size).toBe(6);
    expect(builtinCatalog.covers).toHaveLength(8);
    expect(builtinCatalog.videoBackgrounds).toHaveLength(6);
  });

  it('semua sampul memakai kanvas 720 × 1280 dan jendela/judul di dalam kanvas', () => {
    for (const cover of flipbookCovers) {
      expect(cover.canvas.width, cover.id).toBe(720);
      expect(cover.canvas.height, cover.id).toBe(1280);
      expect(cover.window.x + cover.window.width, cover.id).toBeLessThanOrEqual(720);
      expect(cover.window.y + cover.window.height, cover.id).toBeLessThanOrEqual(1280);
      expect(cover.titleArea.x + cover.titleArea.width, cover.id).toBeLessThanOrEqual(720);
      expect(cover.titleArea.y + cover.titleArea.height, cover.id).toBeLessThanOrEqual(1280);
    }
  });

  it('semua latar video memakai motion yang didukung dan palet valid', () => {
    const motions = new Set(videoBackgrounds.map((bg) => bg.motion));
    expect(motions.size).toBe(6);
    for (const bg of videoBackgrounds) {
      expect(bg.palette.length).toBeGreaterThanOrEqual(2);
      expect(bg.palette.length).toBeLessThanOrEqual(4);
      expect(bg.speed).toBeGreaterThanOrEqual(0.1);
      expect(bg.speed).toBeLessThanOrEqual(1.5);
    }
  });

  it('menolak sampul dan latar video tidak sah', () => {
    const cover = structuredClone(flipbookCovers[0]);
    expect(() => validateFlipbookCover({ ...cover, canvas: { ...cover.canvas, width: 900 } })).toThrow();
    expect(() => validateFlipbookCover({ ...cover, version: 2 })).toThrow();
    expect(() =>
      validateFlipbookCover({
        ...cover,
        window: { x: 600, y: 300, width: 560, height: 780 }
      })
    ).toThrow();
    expect(() =>
      validateFlipbookCover({
        ...cover,
        decorations: [{ type: 'triangle', color: '#FFFFFF' }]
      })
    ).toThrow();

    const bg = structuredClone(videoBackgrounds[0]);
    expect(() => validateVideoBackground({ ...bg, motion: 'zoom' })).toThrow();
    expect(() => validateVideoBackground({ ...bg, palette: ['#FFFFFF'] })).toThrow();
    expect(() => validateVideoBackground({ ...bg, speed: 3 })).toThrow();
    expect(() => validateVideoBackground({ ...bg, palette: ['putih', '#000000'] })).toThrow();
  });

  it('matriks 8 × 6 = 48 kombinasi sampul dan latar video didukung', () => {
    const combos = new Set<string>();
    for (const cover of flipbookCovers) {
      for (const bg of videoBackgrounds) {
        combos.add(`${cover.id}×${bg.id}`);
      }
    }
    expect(combos.size).toBe(48);
  });

  it('kontrak GIF dan video mengikuti P-04 Flipbook', () => {
    expect(FLIPBOOK_GIF_FRAMES).toBe(50);
    expect(FLIPBOOK_GIF_DELAY_MS).toBe(100);
    expect(FLIPBOOK_GIF_TOTAL_MS).toBe(5000);
    expect(FLIPBOOK_VIDEO_DURATION_MS).toBe(5000);
  });
});
