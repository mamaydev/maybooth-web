import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { syntheticPortraitBuffer } from './support/portrait';
import {
  openUploadBooth,
  selectBackdrop,
  selectDesign,
  selectFilter,
  selectPaper,
  uploadBuffers,
  uploadPhotos,
  waitForStrip
} from './support/strip';

interface CatalogItemDoc {
  kind: string;
  slug: string;
  name: string;
  is_new: boolean;
  sort_order: number;
  spec: Record<string, unknown>;
}

interface CatalogDoc {
  schema_version: number;
  renderer: { strip_spec: number; look_spec: number };
  items: CatalogItemDoc[];
}

const fixturePath = path.resolve('tests/fixtures/catalog-response.json');

function loadFixtureDoc(): CatalogDoc {
  return JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as CatalogDoc;
}

function catalogWithFilmPerakApi(): CatalogDoc {
  const base = loadFixtureDoc();
  const film = JSON.parse(
    fs.readFileSync(path.resolve('src/lib/designs/film-perak.json'), 'utf8')
  ) as Record<string, unknown>;
  const filmItem: CatalogItemDoc = {
    kind: 'strip_design',
    slug: 'film-perak',
    name: 'Film Perak API',
    is_new: film.isNew === true,
    sort_order: 1,
    spec: { ...film, name: 'Film Perak API' }
  };
  const first = base.items[0];
  if (!first) {
    throw new Error('Fixture katalog tidak memiliki item desain.');
  }
  return {
    ...base,
    items: [first, filmItem, ...base.items.slice(1)]
  };
}

function fulfillJson(route: Route, value: unknown, status = 200): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(value)
  });
}

test('AC-27 katalog API sukses mengganti item dan mempertahankan pilihan berdasarkan slug', async ({
  page
}) => {
  const response = catalogWithFilmPerakApi();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markSeen!: () => void;
  const seen = new Promise<void>((resolve) => {
    markSeen = resolve;
  });

  await page.route('**/api/v1/catalog', async (route) => {
    markSeen();
    await gate;
    await fulfillJson(route, response);
  });

  await page.goto('/');
  await seen;
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth unggah');

  // Katalog bawaan sudah aktif saat respons API masih ditahan.
  await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(12);
  await page.getByTestId('design-film-perak').click();
  await expect(page.getByTestId('design-film-perak')).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  release();

  await expect(page.getByTestId('design-film-perak')).toContainText('Film Perak API');
  await expect(page.getByTestId('design-film-perak')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(2);
  await expect(page.getByTestId('design-klasik-kertas')).toBeVisible();

  await uploadPhotos(page, ['valid-1.png', 'valid-2.png', 'valid-3.png']);
  const canvas = await waitForStrip(page);
  await expect(canvas).toHaveAttribute('data-design-id', 'film-perak');
  await selectPaper(page, 'kertas-putih');
  await expect(page.getByTestId('paper-kertas-putih')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('AC-27 pilihan yang hilang jatuh ke item pertama yang sah', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markSeen!: () => void;
  const seen = new Promise<void>((resolve) => {
    markSeen = resolve;
  });

  await page.route('**/api/v1/catalog', async (route) => {
    markSeen();
    await gate;
    await fulfillJson(route, loadFixtureDoc());
  });

  await page.goto('/');
  await seen;
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();

  await page.getByTestId('design-sudut-krem').click();
  await page.getByTestId('paper-kertas-krem').click();
  await page.getByTestId('filter-mono').click();
  await page.getByTestId('backdrop-latar-hijau').click();
  await expect(page.getByTestId('design-sudut-krem')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByTestId('paper-kertas-krem')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByTestId('filter-mono')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('backdrop-latar-hijau')).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  release();

  await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(1);
  await expect(page.getByTestId('design-klasik-kertas')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByTestId('paper-default')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByTestId('filter-asli')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('backdrop-off')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('AC-27/CP-16 fallback API mati mempertahankan seluruh katalog bawaan dan pratinjau merender', async ({
  page
}, testInfo) => {
  test.setTimeout(120_000);
  let requests = 0;
  await page.route('**/api/v1/catalog', async (route) => {
    requests += 1;
    await route.abort('failed');
  });

  await openUploadBooth(page);
  const portrait = await syntheticPortraitBuffer(page);
  await uploadBuffers(
    page,
    Array.from({ length: 3 }, (_, index) => ({
      name: `potret-fallback-${index + 1}.png`,
      mimeType: 'image/png',
      buffer: portrait
    }))
  );

  await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(12);
  await expect(page.getByTestId('paper-picker').getByRole('button')).toHaveCount(5);
  await expect(page.getByTestId('filter-picker').getByRole('button')).toHaveCount(8);
  await expect(page.getByTestId('backdrop-picker').getByRole('button')).toHaveCount(13);

  const canvas = await waitForStrip(page);
  await selectDesign(page, 'film-perak');
  await selectPaper(page, 'kertas-krem');
  await selectFilter(page, 'hangat');
  await selectBackdrop(page, 'latar-krem');
  await expect(canvas).toHaveAttribute('data-backdrop-status', 'ready');
  await expect(canvas).toHaveAttribute('data-backdrop-id', 'latar-krem');
  await expect(canvas).toHaveAttribute('data-design-id', 'film-perak');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(requests).toBe(1);

  await page.screenshot({
    path: testInfo.outputPath('cp16-catalog-fallback.png'),
    fullPage: true
  });

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

const fallbackScenarios: Array<{
  name: string;
  respond: (route: Route) => Promise<void>;
}> = [
  {
    name: '503 catalog_unavailable',
    respond: (route) =>
      fulfillJson(
        route,
        {
          error: {
            code: 'catalog_unavailable',
            message: 'Katalog belum tersedia.',
            details: {}
          }
        },
        503
      )
  },
  {
    name: 'respons HTML 200',
    respond: (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><html><body>SPA fallback</body></html>'
      })
  },
  {
    name: 'JSON rusak',
    respond: (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"schema_version":'
      })
  },
  {
    name: 'schema_version salah',
    respond: (route) => {
      const doc = loadFixtureDoc();
      doc.schema_version = 2;
      return fulfillJson(route, doc);
    }
  },
  {
    name: 'versi renderer salah',
    respond: (route) => {
      const doc = loadFixtureDoc();
      doc.renderer.strip_spec = 1;
      return fulfillJson(route, doc);
    }
  },
  {
    name: 'kind tidak dikenal',
    respond: (route) => {
      const doc = loadFixtureDoc();
      const first = doc.items[0];
      if (!first) {
        throw new Error('Fixture kosong.');
      }
      first.kind = 'flipbook_cover';
      return fulfillJson(route, doc);
    }
  },
  {
    name: 'slug duplikat',
    respond: (route) => {
      const doc = loadFixtureDoc();
      const first = doc.items[0];
      if (!first) {
        throw new Error('Fixture kosong.');
      }
      doc.items.push(structuredClone(first));
      return fulfillJson(route, doc);
    }
  },
  {
    name: 'spec tidak valid',
    respond: (route) => {
      const doc = loadFixtureDoc();
      const filter = doc.items.find((item) => item.kind === 'filter');
      if (!filter) {
        throw new Error('Fixture tanpa filter.');
      }
      filter.spec.matrix = [1, 0, 0];
      return fulfillJson(route, doc);
    }
  },
  {
    name: 'kelompok wajib kosong',
    respond: (route) => {
      const doc = loadFixtureDoc();
      doc.items = doc.items.filter((item) => item.kind !== 'paper');
      return fulfillJson(route, doc);
    }
  }
];

for (const scenario of fallbackScenarios) {
  test(`AC-27 fallback katalog untuk ${scenario.name}`, async ({ page }) => {
    let markHandled!: () => void;
    const handled = new Promise<void>((resolve) => {
      markHandled = resolve;
    });
    await page.route('**/api/v1/catalog', async (route) => {
      try {
        await scenario.respond(route);
      } finally {
        markHandled();
      }
    });

    await openUploadBooth(page);
    await handled;
    await page.waitForTimeout(100);

    await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(12);
    await expect(page.getByTestId('paper-picker').getByRole('button')).toHaveCount(5);
    await expect(page.getByTestId('filter-picker').getByRole('button')).toHaveCount(8);
    await expect(page.getByTestId('backdrop-picker').getByRole('button')).toHaveCount(13);
    await expect(page.getByTestId('design-klasik-kertas')).toBeVisible();
    await expect(page.getByTestId('filter-asli')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}

test('AC-27 timeout 3.000 ms mempertahankan katalog bawaan', async ({ page }) => {
  let markHandled!: () => void;
  const handled = new Promise<void>((resolve) => {
    markHandled = resolve;
  });
  await page.route('**/api/v1/catalog', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_400));
    try {
      await fulfillJson(route, loadFixtureDoc());
    } catch {
      // Permintaan sudah dibatalkan klien setelah melewati batas waktu.
    } finally {
      markHandled();
    }
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth unggah');
  await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(12);

  await handled;
  await page.waitForTimeout(100);
  await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(12);
  await expect(page.getByTestId('filter-asli')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('AC-27 permintaan katalog hanya GET tanpa body atau kredensial', async ({
  page
}) => {
  const catalogRequests: Array<{
    method: string;
    url: string;
    body: string | null;
    headers: Record<string, string>;
  }> = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/catalog')) {
      catalogRequests.push({
        method: request.method(),
        url: request.url(),
        body: request.postData(),
        headers: request.headers()
      });
    }
  });
  await page.route('**/api/v1/catalog', (route) => fulfillJson(route, loadFixtureDoc()));

  await page.goto('/');
  await expect.poll(() => catalogRequests.length).toBe(1);

  const request = catalogRequests[0];
  expect(request?.method).toBe('GET');
  expect(request?.url).toMatch(/\/api\/v1\/catalog$/);
  expect(request?.body).toBeNull();
  expect(request?.headers.authorization).toBeUndefined();
  expect(request?.headers.cookie).toBeUndefined();
  expect(request?.headers['content-type']).toBeUndefined();
});
