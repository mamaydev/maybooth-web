export const FLIPBOOK_TITLE_MAX = 24;

export type TitleError = 'too_long' | 'invalid';

export interface TitleValidation {
  ok: boolean;
  value: string;
  count: number;
  error?: TitleError;
}

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

/** Nilai kanonik judul: trim spasi awal/akhir lalu normalisasi NFC. */
export function canonicalizeTitle(input: string): string {
  return input.trim().normalize('NFC');
}

/** Jumlah code point Unicode (bukan code unit UTF-16 dan bukan grapheme). */
export function codePointLength(value: string): number {
  return [...value].length;
}

export function validateFlipbookTitle(input: string): TitleValidation {
  const value = canonicalizeTitle(input);
  const count = codePointLength(value);
  if (value === '') {
    return { ok: true, value, count: 0 };
  }
  if (hasControlCharacter(input)) {
    return { ok: false, value, count, error: 'invalid' };
  }
  if (count > FLIPBOOK_TITLE_MAX) {
    return { ok: false, value, count, error: 'too_long' };
  }
  return { ok: true, value, count };
}
