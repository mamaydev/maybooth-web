import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { CATALOG_TIMEOUT_MS, loadCatalog } from './api';
import { builtinCatalog } from './builtin';
import { validateCatalogResponse } from './validate';

type JsonObject = Record<string, unknown>;

const fixtureText = readFileSync(
  new URL('../../../tests/fixtures/catalog-response.json', import.meta.url),
  'utf8'
);

function loadFixture(): JsonObject {
  return JSON.parse(fixtureText) as JsonObject;
}

function itemsOf(doc: JsonObject): JsonObject[] {
  return doc.items as JsonObject[];
}

function specOf(item: JsonObject): JsonObject {
  return item.spec as JsonObject;
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function fakeFetch(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
): typeof fetch {
  return handler as typeof fetch;
}

describe('katalog bawaan dan fixture kontrak', () => {
  it('menyediakan 16 desain, 4 kertas, 8 filter, 12 latar, 8 sampul, dan 6 latar video', () => {
    expect(builtinCatalog.designs).toHaveLength(16);
    expect(builtinCatalog.papers).toHaveLength(4);
    expect(builtinCatalog.filters).toHaveLength(8);
    expect(builtinCatalog.backdrops).toHaveLength(12);
    expect(builtinCatalog.covers).toHaveLength(8);
    expect(builtinCatalog.videoBackgrounds).toHaveLength(6);
    expect(builtinCatalog.source).toBe('builtin');
  });

  it('menerima fixture kontrak kanonik dengan enam jenis item', () => {
    const raw = loadFixture();
    const catalog = validateCatalogResponse(raw);

    expect(catalog).not.toBeNull();
    expect(catalog?.source).toBe('api');
    expect(catalog?.designs.map((design) => design.id)).toEqual(['klasik-kertas']);
    expect(catalog?.designs[0]?.variants['2']?.slots).toHaveLength(2);
    expect(catalog?.papers.map((paper) => paper.id)).toEqual(['kertas-putih']);
    expect(catalog?.filters.map((filter) => filter.id)).toEqual(['asli']);
    expect(catalog?.backdrops.map((backdrop) => backdrop.id)).toEqual(['latar-krem']);
    expect(catalog?.covers.map((cover) => cover.id)).toEqual(['fajar-kertas']);
    expect(catalog?.videoBackgrounds.map((bg) => bg.id)).toEqual(['ombak-senja']);
    expect(itemsOf(raw).map((item) => item.kind)).toEqual([
      'strip_design',
      'paper',
      'filter',
      'background',
      'flipbook_cover',
      'video_background'
    ]);
  });

  it('menerima API lama tanpa jenis flipbook dan memakai bawaan flipbook', () => {
    const doc = loadFixture();
    doc.items = itemsOf(doc).filter(
      (item) => item.kind !== 'flipbook_cover' && item.kind !== 'video_background'
    );
    (doc.renderer as JsonObject).flipbook_cover_spec = undefined;
    (doc.renderer as JsonObject).video_background_spec = undefined;
    const catalog = validateCatalogResponse(doc);
    expect(catalog).not.toBeNull();
    expect(catalog?.covers).toHaveLength(8);
    expect(catalog?.videoBackgrounds).toHaveLength(6);
  });

  it('menolak jenis flipbook tanpa versi renderer yang sesuai', () => {
    const doc = loadFixture();
    delete (doc.renderer as JsonObject).flipbook_cover_spec;
    expect(validateCatalogResponse(doc)).toBeNull();
  });

  it('menolak nilai yang bukan envelope objek', () => {
    expect(validateCatalogResponse(null)).toBeNull();
    expect(validateCatalogResponse([])).toBeNull();
    expect(validateCatalogResponse('katalog')).toBeNull();
    expect(validateCatalogResponse({})).toBeNull();
  });

  const mutations: Array<[string, (doc: JsonObject) => void]> = [
    ['schema_version salah', (doc) => (doc.schema_version = 2)],
    ['renderer bukan objek', (doc) => (doc.renderer = null)],
    ['renderer strip_spec salah', (doc) => {
      (doc.renderer as JsonObject).strip_spec = 1;
    }],
    ['renderer look_spec salah', (doc) => {
      (doc.renderer as JsonObject).look_spec = 2;
    }],
    ['items bukan array', (doc) => (doc.items = {})],
    ['items kosong', (doc) => (doc.items = [])],
    ['item bukan objek', (doc) => itemsOf(doc).push('bukan objek' as unknown as JsonObject)],
    ['kind tak dikenal', (doc) => {
      itemsOf(doc)[0]!.kind = 'template_lain';
    }],
    ['renderer flipbook_cover_spec salah', (doc) => {
      (doc.renderer as JsonObject).flipbook_cover_spec = 2;
    }],
    ['renderer video_background_spec salah', (doc) => {
      (doc.renderer as JsonObject).video_background_spec = 2;
    }],
    ['sampul kanvas salah', (doc) => {
      const cover = itemsOf(doc).find((item) => item.kind === 'flipbook_cover')!;
      (specOf(cover).canvas as JsonObject).width = 900;
    }],
    ['sampul warna tidak valid', (doc) => {
      const cover = itemsOf(doc).find((item) => item.kind === 'flipbook_cover')!;
      specOf(cover).canvas = { width: 720, height: 1280, background: 'krem' };
    }],
    ['latar video motion tidak dikenal', (doc) => {
      const bg = itemsOf(doc).find((item) => item.kind === 'video_background')!;
      specOf(bg).motion = 'zoom';
    }],
    ['latar video palet satu warna', (doc) => {
      const bg = itemsOf(doc).find((item) => item.kind === 'video_background')!;
      specOf(bg).palette = ['#FFFFFF'];
    }],
    ['latar video speed di luar batas', (doc) => {
      const bg = itemsOf(doc).find((item) => item.kind === 'video_background')!;
      specOf(bg).speed = 3;
    }],
    ['slug tidak valid', (doc) => {
      itemsOf(doc)[0]!.slug = 'Klasik_Kertas';
    }],
    ['slug duplikat', (doc) => {
      itemsOf(doc).push(structuredClone(itemsOf(doc)[0]!));
    }],
    ['name kosong', (doc) => {
      itemsOf(doc)[0]!.name = '   ';
    }],
    ['name terlalu panjang', (doc) => {
      itemsOf(doc)[0]!.name = 'x'.repeat(61);
    }],
    ['name tidak sama dengan spec.name', (doc) => {
      itemsOf(doc)[0]!.name = 'Nama Lain';
    }],
    ['is_new bukan boolean', (doc) => {
      itemsOf(doc)[0]!.is_new = 'false';
    }],
    ['sort_order negatif', (doc) => {
      itemsOf(doc)[0]!.sort_order = -1;
    }],
    ['sort_order bukan integer', (doc) => {
      itemsOf(doc)[0]!.sort_order = 1.5;
    }],
    ['spec.id tidak sama dengan slug', (doc) => {
      specOf(itemsOf(doc)[1]!).id = 'kertas-lain';
    }],
    ['is_new tidak konsisten dengan spec.isNew', (doc) => {
      itemsOf(doc)[0]!.is_new = true;
    }],
    ['spec.isNew true dengan is_new false', (doc) => {
      specOf(itemsOf(doc)[0]!).isNew = true;
    }],
    ['desain tanpa varian 4', (doc) => {
      const variants = specOf(itemsOf(doc)[0]!).variants as JsonObject;
      delete variants['4'];
    }],
    ['desain dengan kunci varian asing', (doc) => {
      const variants = specOf(itemsOf(doc)[0]!).variants as JsonObject;
      variants['5'] = variants['4'];
    }],
    ['varian 2 dengan jumlah slot salah', (doc) => {
      const variants = specOf(itemsOf(doc)[0]!).variants as Record<string, JsonObject>;
      (variants['2']?.slots as unknown[]).pop();
    }],
    ['versi spec desain salah', (doc) => {
      specOf(itemsOf(doc)[0]!).version = 1;
    }],
    ['warna kertas tidak valid', (doc) => {
      specOf(itemsOf(doc)[1]!).color = 'putih';
    }],
    ['matriks filter tidak valid', (doc) => {
      specOf(itemsOf(doc)[2]!).matrix = [1, 0, 0];
    }],
    ['jenis latar tidak valid', (doc) => {
      specOf(itemsOf(doc)[3]!).kind = 'foto';
    }]
  ];

  for (const [name, mutate] of mutations) {
    it(`menolak mutasi fixture: ${name}`, () => {
      const doc = loadFixture();
      mutate(doc);
      expect(validateCatalogResponse(doc)).toBeNull();
    });
  }

  for (const kind of ['strip_design', 'paper', 'filter', 'background']) {
    it(`menolak kelompok wajib kosong: ${kind}`, () => {
      const doc = loadFixture();
      doc.items = itemsOf(doc).filter((item) => item.kind !== kind);
      expect(validateCatalogResponse(doc)).toBeNull();
    });
  }
});

describe('loadCatalog', () => {
  it('memuat fixture lewat GET tanpa body dan mengembalikan katalog API', async () => {
    const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
    const fetchImpl = fakeFetch(async (input, init) => {
      calls.push({ input, init });
      return new Response(fixtureText, {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const catalog = await loadCatalog({ fetchImpl });

    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.input)).toBe('/api/v1/catalog');
    expect(calls[0]?.init?.method).toBe('GET');
    expect(calls[0]?.init?.headers).toEqual({ Accept: 'application/json' });
    expect(calls[0]?.init?.body).toBeUndefined();
    expect(callSignal(calls[0]?.init)).toBeInstanceOf(AbortSignal);
    expect(catalog?.source).toBe('api');
    expect(catalog?.designs[0]?.id).toBe('klasik-kertas');
  });

  it('memakai baseUrl bila diberikan', async () => {
    const urls: string[] = [];
    const fetchImpl = fakeFetch(async (input) => {
      urls.push(String(input));
      return new Response(fixtureText, { status: 200 });
    });

    await loadCatalog({ fetchImpl, baseUrl: 'http://127.0.0.1:8080' });

    expect(urls).toEqual(['http://127.0.0.1:8080/api/v1/catalog']);
  });

  const failures: Array<[string, () => Promise<Response>]> = [
    [
      'status 503',
      async () =>
        jsonResponse(
          { error: { code: 'catalog_unavailable', message: 'x', details: {} } },
          503
        )
    ],
    [
      'status 200 HTML',
      async () =>
        new Response('<!doctype html><html><body>SPA</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' }
        })
    ],
    [
      'status 200 JSON rusak',
      async () =>
        new Response('{"schema_version":', {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
    ],
    [
      'jaringan gagal',
      async () => {
        throw new TypeError('fetch failed');
      }
    ],
    [
      'schema_version salah',
      async () => {
        const doc = loadFixture();
        doc.schema_version = 2;
        return jsonResponse(doc);
      }
    ],
    [
      'mutasi kind tak dikenal',
      async () => {
        const doc = loadFixture();
        itemsOf(doc)[0]!.kind = 'template_lain';
        return jsonResponse(doc);
      }
    ]
  ];

  for (const [name, respond] of failures) {
    it(`mengembalikan null untuk ${name}`, async () => {
      const fetchImpl = fakeFetch(respond);
      await expect(loadCatalog({ fetchImpl })).resolves.toBeNull();
    });
  }

  it('membatalkan permintaan dan memakai fallback setelah 3.000 ms', async () => {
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

      const pending = loadCatalog({ fetchImpl });
      await vi.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS - 1);
      expect(aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toBeNull();
      expect(aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tetap timeout meski fetch tidak menanggapi abort', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = fakeFetch(() => new Promise<Response>(() => {}));
      const pending = loadCatalog({ fetchImpl });
      await vi.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS);
      await expect(pending).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

function callSignal(init?: RequestInit): AbortSignal | null | undefined {
  return init?.signal;
}
