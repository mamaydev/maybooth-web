import { describe, expect, it } from 'vitest';

import {
  canShareFile,
  createShareFile,
  isInAppBrowser
} from './share';

describe('helper berbagi dan simpan', () => {
  it('mendeteksi peramban dalam aplikasi', () => {
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0'
      )
    ).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 FBAN/FBIOS;FBAV/400.0')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 TikTok 30.0')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 Line/13.0')).toBe(true);
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/160.0 Safari/537.36'
      )
    ).toBe(false);
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'
      )
    ).toBe(false);
  });

  it('membuat File untuk Web Share dengan nama dan tipe', () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const file = createShareFile(blob, 'maybooth-strip-4.png', 'image/png');

    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe('maybooth-strip-4.png');
    expect(file.type).toBe('image/png');
    expect(file.size).toBe(3);
  });

  it('mengembalikan false bila Web Share tidak tersedia', () => {
    const file = new File([new Uint8Array([1])], 'uji.png', {
      type: 'image/png'
    });
    expect(canShareFile(file)).toBe(false);
  });
});
