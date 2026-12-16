import { describe, expect, it } from 'vitest';

import {
  baseVideoMime,
  exportFileName,
  GIF_DELAY_MS,
  GIF_HEIGHT,
  GIF_WIDTH,
  revealCount,
  selectVideoMime,
  STRIP_HEIGHT,
  STRIP_WIDTH,
  VIDEO_BITRATE,
  VIDEO_DURATION_MS,
  VIDEO_HEIGHT,
  VIDEO_MIME_CANDIDATES,
  VIDEO_TOLERANCE_MS,
  VIDEO_WIDTH,
  videoExtension,
  videoRevealCount
} from './spec';

describe('kontrak format ekspor S4', () => {
  it('menetapkan konstanta P-04', () => {
    expect(STRIP_WIDTH).toBe(900);
    expect(STRIP_HEIGHT).toBe(2700);
    expect(GIF_WIDTH).toBe(450);
    expect(GIF_HEIGHT).toBe(1350);
    expect(GIF_DELAY_MS).toBe(1250);
    expect(VIDEO_WIDTH).toBe(450);
    expect(VIDEO_HEIGHT).toBe(1350);
    expect(VIDEO_DURATION_MS).toBe(5000);
    expect(VIDEO_TOLERANCE_MS).toBe(250);
    expect(VIDEO_BITRATE).toBe(4_000_000);
  });

  it('memilih MIME video sesuai urutan prioritas', () => {
    expect(VIDEO_MIME_CANDIDATES).toEqual([
      'video/mp4;codecs=avc1.42E01E',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ]);

    expect(selectVideoMime(() => true)).toBe('video/mp4;codecs=avc1.42E01E');
    expect(selectVideoMime((mime) => mime === 'video/webm;codecs=vp8')).toBe(
      'video/webm;codecs=vp8'
    );
    expect(selectVideoMime((mime) => mime === 'video/webm')).toBe('video/webm');
    expect(selectVideoMime(() => false)).toBeNull();
  });

  it('melewati kandidat MIME yang pemeriksaannya melempar', () => {
    expect(
      selectVideoMime((mime) => {
        if (mime.includes('mp4')) {
          throw new TypeError('tidak didukung');
        }
        return mime.includes('vp9');
      })
    ).toBe('video/webm;codecs=vp9');
  });

  it('menurunkan tipe dasar dan ekstensi video', () => {
    expect(baseVideoMime('video/mp4;codecs=avc1.42E01E')).toBe('video/mp4');
    expect(baseVideoMime('video/webm')).toBe('video/webm');
    expect(videoExtension('video/mp4;codecs=avc1.42E01E')).toBe('mp4');
    expect(videoExtension('video/webm;codecs=vp9')).toBe('webm');
  });

  it('menyusun nama berkas tanpa data pribadi', () => {
    expect(exportFileName(4, 'png')).toBe('maybooth-strip-4.png');
    expect(exportFileName(3, 'gif')).toBe('maybooth-strip-3.gif');
    expect(exportFileName(4, 'video', 'mp4')).toBe('maybooth-strip-4.mp4');
    expect(exportFileName(3, 'video', 'webm')).toBe('maybooth-strip-3.webm');
    expect(exportFileName(4, 'video')).toBe('maybooth-strip-4.mp4');
  });

  it('menghitung reveal GIF kumulatif 3/4 frame', () => {
    expect(Array.from({ length: 3 }, (_, index) => revealCount(index, 3))).toEqual([
      1, 2, 3
    ]);
    expect(Array.from({ length: 4 }, (_, index) => revealCount(index, 4))).toEqual([
      1, 2, 3, 4
    ]);
    expect(revealCount(0, 0)).toBe(0);
    expect(revealCount(9, 4)).toBe(4);
  });

  it('memetakan progres video ke jumlah foto terlihat', () => {
    expect(videoRevealCount(0, 4)).toBe(1);
    expect(videoRevealCount(0.24, 4)).toBe(1);
    expect(videoRevealCount(0.25, 4)).toBe(2);
    expect(videoRevealCount(0.5, 4)).toBe(3);
    expect(videoRevealCount(0.75, 4)).toBe(4);
    expect(videoRevealCount(1, 4)).toBe(4);
    expect(videoRevealCount(0.67, 3)).toBe(3);
    expect(videoRevealCount(1, 0)).toBe(0);
  });
});
