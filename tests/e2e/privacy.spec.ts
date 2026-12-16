import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

import { auditMediaTransfers } from '../../src/lib/privacy/audit';
import { APP_ORIGIN, installEgressAudit } from './support/egress';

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
