import { describe, expect, it, vi } from 'vitest';

import {
  FEEDBACK_TIMEOUT_MS,
  MAX_MESSAGE_LENGTH,
  MAX_OPTIONAL_LENGTH,
  submitFeedback,
  validateFeedbackValues
} from './api';

function fakeFetch(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): typeof fetch {
  return handler as typeof fetch;
}

function jsonResponse(value: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
}

describe('validateFeedbackValues', () => {
  it('menormalkan nilai valid dan menghilangkan field opsional kosong', () => {
    const result = validateFeedbackValues({
      category: 'bug',
      message: '  Baris satu\n\tBaris dua 😀  ',
      contact: '  @tama  ',
      mediaReference: '   '
    });

    expect(result.errors).toEqual({});
    expect(result.payload).toEqual({
      category: 'bug',
      message: 'Baris satu\n\tBaris dua 😀',
      contact: '@tama'
    });
  });

  it('menyertakan media_reference saat diisi dan tidak mengirim field kosong', () => {
    const withMedia = validateFeedbackValues({
      category: 'lainnya',
      message: 'Pesan',
      contact: '',
      mediaReference: '  desain klasik-kertas, GIF  '
    });
    expect(withMedia.payload).toEqual({
      category: 'lainnya',
      message: 'Pesan',
      media_reference: 'desain klasik-kertas, GIF'
    });

    const minimal = validateFeedbackValues({
      category: 'saran',
      message: 'Pesan',
      contact: '',
      mediaReference: ''
    });
    expect(minimal.payload).toEqual({ category: 'saran', message: 'Pesan' });
  });

  it('menolak kategori kosong atau tidak dikenal', () => {
    const empty = validateFeedbackValues({
      category: '   ',
      message: 'Pesan',
      contact: '',
      mediaReference: ''
    });
    expect(empty.payload).toBeNull();
    expect(empty.errors.category).toBe('required');

    const invalid = validateFeedbackValues({
      category: 'keluhan',
      message: 'Pesan',
      contact: '',
      mediaReference: ''
    });
    expect(invalid.payload).toBeNull();
    expect(invalid.errors.category).toBe('invalid_enum');
  });

  it('menolak pesan kosong dan karakter NUL', () => {
    const empty = validateFeedbackValues({
      category: 'saran',
      message: ' \n\t ',
      contact: '',
      mediaReference: ''
    });
    expect(empty.errors.message).toBe('required');

    const nul = validateFeedbackValues({
      category: 'saran',
      message: 'Pesan\u0000tersembunyi',
      contact: '',
      mediaReference: ''
    });
    expect(nul.errors.message).toBe('invalid');
  });

  it('menguji batas 1000 dan 1001 code point untuk pesan', () => {
    const valid = validateFeedbackValues({
      category: 'saran',
      message: '😀'.repeat(MAX_MESSAGE_LENGTH),
      contact: '',
      mediaReference: ''
    });
    expect(valid.payload?.message).toHaveLength('😀'.repeat(MAX_MESSAGE_LENGTH).length);
    expect(valid.errors).toEqual({});

    const tooLong = validateFeedbackValues({
      category: 'saran',
      message: '😀'.repeat(MAX_MESSAGE_LENGTH + 1),
      contact: '',
      mediaReference: ''
    });
    expect(tooLong.payload).toBeNull();
    expect(tooLong.errors.message).toBe('too_long');
  });

  it('menguji batas 200 dan 201 code point untuk kontak dan referensi media', () => {
    const valid = validateFeedbackValues({
      category: 'saran',
      message: 'Pesan',
      contact: 'é'.repeat(MAX_OPTIONAL_LENGTH),
      mediaReference: 'ü'.repeat(MAX_OPTIONAL_LENGTH)
    });
    expect(valid.errors).toEqual({});
    expect(Array.from(valid.payload?.contact ?? '')).toHaveLength(200);
    expect(Array.from(valid.payload?.media_reference ?? '')).toHaveLength(200);

    const tooLong = validateFeedbackValues({
      category: 'saran',
      message: 'Pesan',
      contact: 'c'.repeat(MAX_OPTIONAL_LENGTH + 1),
      mediaReference: 'm'.repeat(MAX_OPTIONAL_LENGTH + 1)
    });
    expect(tooLong.payload).toBeNull();
    expect(tooLong.errors.contact).toBe('too_long');
    expect(tooLong.errors.mediaReference).toBe('too_long');
  });

  it('menolak NUL pada kontak dan referensi media', () => {
    const result = validateFeedbackValues({
      category: 'saran',
      message: 'Pesan',
      contact: 'a\u0000b',
      mediaReference: 'x\u0000y'
    });
    expect(result.payload).toBeNull();
    expect(result.errors.contact).toBe('invalid');
    expect(result.errors.mediaReference).toBe('invalid');
  });
});

describe('submitFeedback', () => {
  it('mengirim JSON tanpa media dan memetakan sukses 201', async () => {
    const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    const fetchImpl = fakeFetch(async (input, init) => {
      calls.push({ input, init });
      return jsonResponse({ id: 'abc-123', status: 'received' }, 201);
    });

    const result = await submitFeedback(
      { category: 'saran', message: 'Halo', contact: '@tama' },
      { fetchImpl }
    );

    expect(result).toEqual({ ok: true, id: 'abc-123', status: 'received' });
    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.input)).toBe('/api/v1/feedback');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json'
    });
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      category: 'saran',
      message: 'Halo',
      contact: '@tama'
    });
    expect(String(calls[0]?.init?.body)).not.toContain('media_reference');
  });

  it('mengembalikan kode dan field galat 422 tanpa nilai kiriman', async () => {
    const fetchImpl = fakeFetch(async () =>
      jsonResponse(
        {
          error: {
            code: 'validation_failed',
            message: 'Periksa kembali isianmu.',
            details: {
              fields: { message: 'too_long', contact: 'too_long', extra: 'x' }
            }
          }
        },
        422
      )
    );

    const result = await submitFeedback(
      { category: 'saran', message: 'Pesan' },
      { fetchImpl }
    );

    expect(result).toEqual({
      ok: false,
      code: 'validation_failed',
      fields: { message: 'too_long', contact: 'too_long', extra: 'x' },
      retryAfter: undefined,
      status: 422
    });
  });

  it('membaca Retry-After pada 429 dan membulatkannya ke atas', async () => {
    const fetchImpl = fakeFetch(async () =>
      jsonResponse(
        {
          error: {
            code: 'rate_limited',
            message: 'Terlalu banyak permintaan.',
            details: {}
          }
        },
        429,
        { 'Retry-After': '125.2' }
      )
    );

    const result = await submitFeedback(
      { category: 'saran', message: 'Pesan' },
      { fetchImpl }
    );

    expect(result).toMatchObject({
      ok: false,
      code: 'rate_limited',
      retryAfter: 126,
      status: 429
    });
  });

  it('memberi retryAfter undefined saat header tidak ada atau tidak sah', async () => {
    const fetchImpl = fakeFetch(async () =>
      jsonResponse(
        {
          error: {
            code: 'rate_limited',
            message: 'Terlalu banyak permintaan.',
            details: {}
          }
        },
        429
      )
    );
    const result = await submitFeedback(
      { category: 'saran', message: 'Pesan' },
      { fetchImpl }
    );
    expect(result).toMatchObject({ ok: false, code: 'rate_limited' });
    if (!result.ok) {
      expect(result.retryAfter).toBeUndefined();
    }
  });

  it('memetakan galat server, respons non-JSON, dan sukses 201 rusak', async () => {
    const unavailable = await submitFeedback(
      { category: 'saran', message: 'Pesan' },
      {
        fetchImpl: fakeFetch(async () =>
          jsonResponse(
            {
              error: {
                code: 'feedback_unavailable',
                message: 'Belum dapat disimpan.',
                details: {}
              }
            },
            503
          )
        )
      }
    );
    expect(unavailable).toMatchObject({
      ok: false,
      code: 'feedback_unavailable',
      status: 503
    });

    const html = await submitFeedback(
      { category: 'saran', message: 'Pesan' },
      {
        fetchImpl: fakeFetch(
          async () =>
            new Response('<html>galat</html>', {
              status: 500,
              headers: { 'Content-Type': 'text/html' }
            })
        )
      }
    );
    expect(html).toMatchObject({ ok: false, code: 'unexpected', status: 500 });

    const malformedSuccess = await submitFeedback(
      { category: 'saran', message: 'Pesan' },
      {
        fetchImpl: fakeFetch(async () => jsonResponse({ status: 'received' }, 201))
      }
    );
    expect(malformedSuccess).toMatchObject({
      ok: false,
      code: 'unexpected',
      status: 201
    });
  });

  it('memetakan kegagalan jaringan dan timeout ke kode network', async () => {
    const network = await submitFeedback(
      { category: 'saran', message: 'Pesan' },
      {
        fetchImpl: fakeFetch(async () => {
          throw new TypeError('fetch failed');
        })
      }
    );
    expect(network).toEqual({ ok: false, code: 'network' });

    vi.useFakeTimers();
    try {
      let aborted = false;
      const fetchImpl = fakeFetch(
        (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              aborted = true;
              reject(new DOMException('Aborted', 'AbortError'));
            });
          })
      );
      const pending = submitFeedback(
        { category: 'saran', message: 'Pesan' },
        { fetchImpl }
      );
      await vi.advanceTimersByTimeAsync(FEEDBACK_TIMEOUT_MS);
      await expect(pending).resolves.toEqual({ ok: false, code: 'network' });
      expect(aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
