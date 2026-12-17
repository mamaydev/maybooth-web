import { describe, expect, it } from 'vitest';

import { canonicalizeTitle, codePointLength, FLIPBOOK_TITLE_MAX, validateFlipbookTitle } from './title';

describe('judul flipbook 24 code point', () => {
  it('menerima 24 karakter ASCII dan menolak 25', () => {
    const ok = 'a'.repeat(24);
    const tooLong = 'a'.repeat(25);
    expect(validateFlipbookTitle(ok)).toMatchObject({ ok: true, count: 24 });
    expect(validateFlipbookTitle(tooLong)).toMatchObject({ ok: false, count: 25, error: 'too_long' });
    expect(FLIPBOOK_TITLE_MAX).toBe(24);
  });

  it('menerima judul kosong dan trim spasi', () => {
    expect(validateFlipbookTitle('')).toMatchObject({ ok: true, value: '', count: 0 });
    expect(validateFlipbookTitle('   \t  ')).toMatchObject({ ok: true, value: '', count: 0 });
    expect(validateFlipbookTitle('  Flipbook seru  ')).toMatchObject({
      ok: true,
      value: 'Flipbook seru',
      count: 13
    });
  });

  it('menghitung code point, bukan code unit UTF-16', () => {
    const emoji = '😀'.repeat(24);
    expect(emoji.length).toBe(48);
    expect(codePointLength(emoji)).toBe(24);
    expect(validateFlipbookTitle(emoji)).toMatchObject({ ok: true, count: 24 });
    expect(validateFlipbookTitle('😀'.repeat(25))).toMatchObject({ ok: false, count: 25, error: 'too_long' });
  });

  it('menormalisasi NFC sebelum menghitung batas', () => {
    const decomposed24 = 'e\u0301'.repeat(24);
    expect(validateFlipbookTitle(decomposed24)).toMatchObject({ ok: true, count: 24 });
    expect(canonicalizeTitle(decomposed24)).toBe('é'.repeat(24));
    const decomposed25 = 'e\u0301'.repeat(25);
    expect(validateFlipbookTitle(decomposed25)).toMatchObject({ ok: false, count: 25, error: 'too_long' });
  });

  it('menolak karakter kontrol, NUL, dan baris baru', () => {
    expect(validateFlipbookTitle('a\nb')).toMatchObject({ ok: false, error: 'invalid' });
    expect(validateFlipbookTitle('a\u0000b')).toMatchObject({ ok: false, error: 'invalid' });
    expect(validateFlipbookTitle('a\tb')).toMatchObject({ ok: false, error: 'invalid' });
  });
});
