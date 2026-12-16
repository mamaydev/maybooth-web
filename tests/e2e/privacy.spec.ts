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
const fixture = (name: string): string => path.resolve('tests/e2e/fixtures', name);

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
