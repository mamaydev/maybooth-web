import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { auditMediaTransfers } from '../../src/lib/privacy/audit';
import { APP_ORIGIN, installEgressAudit } from './support/egress';
import {
  clickAndCaptureDownload,
  closeResultDialog,
  installExportInstrumentation,
  openResultDialog,
  readInstrumentation,
  selectResultTab,
  S4_MARKER,
  waitForPhotoReady,
  waitForTabReady
} from './support/export';
import { waitForStrip } from './support/strip';

const MARKER = 'S1_SYNTHETIC_MEDIA_MARKER_c41d';
const S5_MARKER = 'S5_SYNTHETIC_MEDIA_MARKER_5e2a';
const fixture = (name: string): string => path.resolve('tests/e2e/fixtures', name);
const catalogFixture = (): string =>
  fs.readFileSync(path.resolve('tests/fixtures/catalog-response.json'), 'utf8');

async function openUpload(page: Page): Promise<void> {
  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth unggah');
}

async function upload(page: Page, names: string[]): Promise<void> {
  await page.getByTestId('upload-input').setInputFiles(names.map(fixture));
}

test('kontrol negatif: alur unggah, editor, dan reset tidak mengirim media', async ({
  page,
  context
}) => {
  const attempts = await installEgressAudit(context, MARKER);

  await openUpload(page);
  await upload(page, [
    'valid-1.png',
    'valid-2.png',
    'valid-3.png',
    'valid-4.png'
  ]);
  await expect(page.locator('[data-filled="true"]')).toHaveCount(4);

  await page.getByTestId('design-film-perak').click();
  await expect(page.getByTestId('strip-preview-canvas')).toHaveAttribute(
    'data-design-id',
    'film-perak'
  );
  await expect(page.getByTestId('strip-preview-canvas')).toHaveAttribute(
    'data-images-ready',
    'true'
  );

  await page.getByTestId('frame-1').click();
  await page.getByTestId('zoom').evaluate((element) => {
    const input = element as HTMLInputElement;
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Hapus foto' }).click();
  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await page.getByRole('button', { name: 'Ya, reset' }).click();

  await page.waitForTimeout(300);

  expect(attempts).toEqual([]);
  expect(auditMediaTransfers(attempts, MARKER)).toMatchObject({
    status: 'pass',
    attempts: 0,
    markerAttempts: 0
  });
});

test('kontrol negatif: alur kamera, batal, dan reset tidak mengirim media', async ({
  page,
  context
}) => {
  const attempts = await installEgressAudit(context, MARKER);

  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await page.getByRole('button', { name: 'Aktifkan kamera' }).click();
  await expect(page.getByLabel('Pratinjau kamera langsung')).toBeVisible();

  await page.getByRole('button', { name: 'Ambil satu foto' }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');
  await page.getByTestId('frame-0').click();
  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await page.getByRole('button', { name: 'Ya, reset' }).click();

  await page.waitForTimeout(300);

  expect(attempts).toEqual([]);
  expect(auditMediaTransfers(attempts, MARKER).status).toBe('pass');
});

test('kontrol positif: percobaan transfer media terdeteksi lalu diblokir', async ({
  page,
  context
}) => {
  const attempts = await installEgressAudit(context, MARKER);
  const failures: string[] = [];

  page.on('requestfailed', (request) => {
    if (request.url() === 'https://media-sink.invalid/s1-upload') {
      failures.push(request.failure()?.errorText ?? '');
    }
  });

  await page.goto(APP_ORIGIN);
  expect(auditMediaTransfers(attempts, MARKER).status).toBe('pass');

  await page.evaluate(async ({ marker }) => {
    try {
      await fetch('https://media-sink.invalid/s1-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: `synthetic-media=${marker}`
      });
    } catch {
      // Transport dihentikan oleh harness; percobaan sudah tercatat.
    }
  }, { marker: MARKER });

  await expect.poll(() => attempts.length).toBe(1);
  expect(attempts[0]?.url).toBe('https://media-sink.invalid/s1-upload');
  expect(attempts[0]?.method).toBe('POST');
  expect(attempts[0]?.body).toContain(MARKER);

  await expect.poll(() => failures.length).toBe(1);
  expect(failures[0]).toMatch(/BLOCKED|blockedbyclient/i);

  const audit = auditMediaTransfers(attempts, MARKER);
  expect(audit.status).toBe('fail');
  expect(audit.attempts).toBe(1);
  expect(audit.markerAttempts).toBe(1);
});

test('P-03 S4 kontrol positif: percobaan transfer media dengan marker S4 tercatat lalu diblokir', async ({
  page,
  context
}) => {
  const attempts = await installEgressAudit(context, S4_MARKER);
  const failures: string[] = [];

  page.on('requestfailed', (request) => {
    if (request.url() === 'https://media-sink.invalid/s4-export') {
      failures.push(request.failure()?.errorText ?? '');
    }
  });

  await page.goto(APP_ORIGIN);
  expect(auditMediaTransfers(attempts, S4_MARKER).status).toBe('pass');

  await page.evaluate(async ({ marker }) => {
    try {
      await fetch('https://media-sink.invalid/s4-export', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: `synthetic-media=${marker}`
      });
    } catch {
      // Transport dihentikan oleh harness; percobaan sudah tercatat.
    }
  }, { marker: S4_MARKER });

  await expect.poll(() => attempts.length).toBe(1);
  expect(attempts[0]?.url).toBe('https://media-sink.invalid/s4-export');
  expect(attempts[0]?.method).toBe('POST');
  expect(attempts[0]?.body).toContain(S4_MARKER);

  await expect.poll(() => failures.length).toBe(1);
  expect(failures[0]).toMatch(/BLOCKED|blockedbyclient/i);

  const audit = auditMediaTransfers(attempts, S4_MARKER);
  expect(audit.status).toBe('fail');
  expect(audit.attempts).toBe(1);
  expect(audit.markerAttempts).toBe(1);
});

test('P-03 S4: alur ekspor, bagikan, batal, gagal, dan tutup tidak mengirim media; resource dan storage bersih', async ({
  page,
  context
}, testInfo) => {
  test.setTimeout(120_000);
  const attempts = await installEgressAudit(context, S4_MARKER);

  await openUpload(page);
  await upload(page, [
    'valid-1.png',
    'valid-2.png',
    'valid-3.png',
    'valid-4.png'
  ]);
  await waitForStrip(page);
  await installExportInstrumentation(page);

  await page.evaluate(() => {
    const calls: Array<{
      title: string;
      files: Array<{ name: string; type: string; size: number }>;
    }> = [];
    (window as unknown as { __s4Share: { calls: typeof calls } }).__s4Share = {
      calls
    };
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data?: { files?: File[] }) =>
        Array.isArray(data?.files) &&
        data.files.length === 1 &&
        data.files[0] instanceof File
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { title?: string; files?: File[] }) => {
        calls.push({
          title: data.title ?? '',
          files: (data.files ?? []).map((file) => ({
            name: file.name,
            type: file.type,
            size: file.size
          }))
        });
      }
    });
  });

  // Sesi A: pratinjau PNG + GIF dan Web Share, lalu tutup tanpa unduhan.
  await openResultDialog(page);
  await waitForPhotoReady(page);
  await page.getByTestId('share-photo').click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as { __s4Share: { calls: unknown[] } }
          ).__s4Share.calls.length
      )
    )
    .toBe(1);
  await selectResultTab(page, 'gif');
  await waitForTabReady(page, 'gif');
  await page.getByTestId('share-gif').click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as { __s4Share: { calls: unknown[] } }
          ).__s4Share.calls.length
      )
    )
    .toBe(2);
  await closeResultDialog(page);
  await expect(page.getByTestId('open-result')).toBeFocused();
  const resourcesA = await readInstrumentation(page);
  expect(resourcesA.activeUrls).toBe(0);
  expect(resourcesA.workers).toBe(1);
  expect(resourcesA.terminatedWorkers).toBe(1);

  const readStorage = (): Promise<{
    localStorage: number;
    sessionStorage: number;
    indexedDB: number;
    caches: number;
  }> =>
    page.evaluate(async () => ({
      localStorage: localStorage.length,
      sessionStorage: sessionStorage.length,
      indexedDB:
        typeof indexedDB.databases === 'function'
          ? (await indexedDB.databases()).length
          : 0,
      caches: 'caches' in window ? (await caches.keys()).length : 0
    }));

  expect(await readStorage()).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: 0,
    caches: 0
  });

  // Sesi B: unduh GIF, batal video, kegagalan encoder GIF, fallback PNG.
  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'gif');
  await waitForTabReady(page, 'gif');
  const gifDownload = await clickAndCaptureDownload(
    page,
    'download-gif',
    testInfo.outputPath('p03-s4.gif')
  );
  expect(gifDownload.failure).toBeNull();

  await selectResultTab(page, 'video');
  await expect(page.getByTestId('loading-video')).toBeVisible();
  await page.getByTestId('cancel-video').click();
  await expect(page.getByTestId('idle-video')).toBeVisible();
  const resourcesAfterCancel = await readInstrumentation(page);
  expect(resourcesAfterCancel.streams).toBe(1);
  expect(resourcesAfterCancel.endedStreams).toBe(1);
  expect(resourcesAfterCancel.liveTracks).toBe(0);

  await closeResultDialog(page);
  await page.evaluate(() => {
    class FailWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: ((event: { message?: string }) => void) | null = null;
      postMessage(): void {
        setTimeout(() => {
          this.onmessage?.({ data: { type: 'error', message: 'uji' } });
        }, 10);
      }
      terminate(): void {
        // Worker uji tidak memegang sumber daya.
      }
    }
    Object.defineProperty(window, 'Worker', {
      value: FailWorker as unknown as typeof Worker,
      configurable: true,
      writable: true
    });
  });

  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'gif');
  await expect(page.getByTestId('error-gif')).toBeVisible({ timeout: 10_000 });
  const fallbackDownload = await clickAndCaptureDownload(
    page,
    'fallback-png-gif',
    testInfo.outputPath('p03-s4-fallback.png')
  );
  expect(fallbackDownload.failure).toBeNull();
  await closeResultDialog(page);
  const resourcesAfterFallback = await readInstrumentation(page);
  expect(resourcesAfterFallback.activeUrls).toBe(0);
  expect(resourcesAfterFallback.endedStreams).toBe(resourcesAfterFallback.streams);

  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await page.getByRole('button', { name: 'Ya, reset' }).click();
  await page.waitForTimeout(200);
  await page.reload();
  await page.waitForTimeout(200);

  expect(attempts).toEqual([]);
  const audit = auditMediaTransfers(attempts, S4_MARKER);
  expect(audit).toMatchObject({
    status: 'pass',
    attempts: 0,
    markerAttempts: 0
  });
  expect(await readStorage()).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: 0,
    caches: 0
  });

  const shareCalls = await page
    .evaluate(
      () =>
        (
          window as unknown as { __s4Share?: { calls: unknown[] } }
        ).__s4Share?.calls ?? []
    )
    .catch(() => []);

  fs.writeFileSync(
    testInfo.outputPath('p03-s4-audit.json'),
    `${JSON.stringify(
      {
        marker: S4_MARKER,
        audit,
        attempts,
        resourcesA,
        resourcesAfterCancel,
        resourcesAfterFallback,
        shareCallsAfterReload: shareCalls.length,
        downloads: [
          gifDownload.suggestedFilename,
          fallbackDownload.suggestedFilename
        ]
      },
      null,
      2
    )}\n`
  );
});

test('P-05 S5 kontrol positif: percobaan transfer media dengan marker S5 tercatat lalu diblokir', async ({
  page,
  context
}) => {
  const attempts = await installEgressAudit(context, S5_MARKER);
  const failures: string[] = [];

  page.on('requestfailed', (request) => {
    if (request.url() === 'https://media-sink.invalid/s5-upload') {
      failures.push(request.failure()?.errorText ?? '');
    }
  });

  await page.goto(APP_ORIGIN);
  expect(auditMediaTransfers(attempts, S5_MARKER).status).toBe('pass');

  await page.evaluate(async ({ marker }) => {
    try {
      await fetch('https://media-sink.invalid/s5-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: `synthetic-media=${marker}`
      });
    } catch {
      // Transport dihentikan oleh harness; percobaan sudah tercatat.
    }
  }, { marker: S5_MARKER });

  await expect.poll(() => attempts.length).toBe(1);
  expect(attempts[0]?.url).toBe('https://media-sink.invalid/s5-upload');
  expect(attempts[0]?.method).toBe('POST');
  expect(attempts[0]?.body).toContain(S5_MARKER);
  await expect.poll(() => failures.length).toBe(1);
  expect(failures[0]).toMatch(/BLOCKED|blockedbyclient/i);

  const audit = auditMediaTransfers(attempts, S5_MARKER);
  expect(audit.status).toBe('fail');
  expect(audit.attempts).toBe(1);
  expect(audit.markerAttempts).toBe(1);
});

test('P-05 S5: katalog aktif dan masukan tidak mengirim media/berkas; alur booth tetap 0 transfer keluar', async ({
  page,
  context
}, testInfo) => {
  const attempts = await installEgressAudit(context, S5_MARKER);
  const apiRequests: Array<{
    url: string;
    method: string;
    body: string | null;
    headers: Record<string, string>;
  }> = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/')) {
      apiRequests.push({
        url: request.url(),
        method: request.method(),
        body: request.postData(),
        headers: request.headers()
      });
    }
  });

  let markCatalogSeen!: () => void;
  const catalogSeen = new Promise<void>((resolve) => {
    markCatalogSeen = resolve;
  });
  await page.route('**/api/v1/catalog', async (route) => {
    markCatalogSeen();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: catalogFixture()
    });
  });
  await page.route('**/api/v1/feedback', (route) =>
    route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'privasi-s5', status: 'received' })
    })
  );

  await page.goto(APP_ORIGIN);
  await catalogSeen;
  await expect
    .poll(() => apiRequests.filter((request) => request.url.includes('/catalog')).length)
    .toBe(1);

  const trigger = page.getByRole('button', { name: 'Kirim masukan', exact: true });
  await trigger.click();
  const dialog = page.getByTestId('feedback-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
  await dialog.getByLabel('Pesan').fill('Uji privasi S5 tanpa media');
  await dialog.getByLabel('Kontak (opsional)').fill('@sintetis');
  await dialog.getByLabel('Referensi media (opsional)').fill('desain klasik-kertas, PNG');
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog.getByTestId('feedback-success')).toBeVisible();
  await dialog.getByTestId('feedback-success-close').click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await upload(page, ['valid-1.png', 'valid-2.png', 'valid-3.png']);
  await waitForStrip(page);
  await expect(page.getByTestId('design-klasik-kertas')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page.waitForTimeout(300);

  expect(attempts).toEqual([]);
  expect(auditMediaTransfers(attempts, S5_MARKER).status).toBe('pass');

  const catalogRequests = apiRequests.filter((request) => request.url.includes('/catalog'));
  const feedbackRequests = apiRequests.filter((request) => request.url.includes('/feedback'));
  expect(catalogRequests).toHaveLength(1);
  expect(feedbackRequests).toHaveLength(1);

  const catalogRequest = catalogRequests[0];
  expect(catalogRequest?.method).toBe('GET');
  expect(catalogRequest?.url).toMatch(/\/api\/v1\/catalog$/);
  expect(catalogRequest?.body).toBeNull();
  expect(catalogRequest?.headers.authorization).toBeUndefined();
  expect(catalogRequest?.headers.cookie).toBeUndefined();

  const feedbackRequest = feedbackRequests[0];
  expect(feedbackRequest?.method).toBe('POST');
  expect(feedbackRequest?.url).toMatch(/\/api\/v1\/feedback$/);
  expect(feedbackRequest?.headers['content-type']).toContain('application/json');
  const payload = JSON.parse(feedbackRequest?.body ?? '') as Record<string, unknown>;
  expect(Object.keys(payload).sort()).toEqual([
    'category',
    'contact',
    'media_reference',
    'message'
  ]);
  expect(payload).toEqual({
    category: 'saran',
    message: 'Uji privasi S5 tanpa media',
    contact: '@sintetis',
    media_reference: 'desain klasik-kertas, PNG'
  });
  for (const request of apiRequests) {
    expect(request.headers['content-type'] ?? '').not.toContain('multipart/form-data');
    expect(request.body ?? '').not.toMatch(/valid-|data:image|filename|S5_SYNTHETIC/i);
  }

  fs.writeFileSync(
    testInfo.outputPath('p05-s5-privacy-audit.json'),
    `${JSON.stringify(
      {
        marker: S5_MARKER,
        audit: auditMediaTransfers(attempts, S5_MARKER),
        attempts,
        apiRequests
      },
      null,
      2
    )}\n`
  );
});
