import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';

function fulfillJson(route: Route, value: unknown, status: number, headers?: Record<string, string>) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers,
    body: JSON.stringify(value)
  });
}

async function openFeedback(page: Page) {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Kirim masukan', exact: true });
  await trigger.click();
  const dialog = page.getByTestId('feedback-dialog');
  await expect(dialog).toBeVisible();
  return { trigger, dialog };
}

test('dialog masukan dapat dibuka, terperangkap fokus, ditutup Esc, dan aksesibel', async ({
  page
}) => {
  const { trigger, dialog } = await openFeedback(page);

  await expect(page.getByRole('dialog', { name: 'Kirim masukan' })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Saran', exact: true })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: 'Lapor bug', exact: true })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Lainnya', exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Pesan')).toBeVisible();
  await expect(dialog.getByTestId('feedback-message-counter')).toHaveText('0/1000');
  await expect(dialog.getByLabel('Kontak (opsional)')).toBeVisible();
  await expect(dialog.getByLabel('Referensi media (opsional)')).toBeVisible();
  await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
  await expect(dialog.locator('form')).not.toHaveAttribute('enctype', /multipart/);

  await expect(dialog.getByRole('radio', { name: 'Saran', exact: true })).toBeFocused();

  const submit = dialog.locator('button[type="submit"]');
  await submit.focus();
  await page.keyboard.press('Tab');
  await expect(dialog.getByTestId('feedback-close')).toBeFocused();

  await dialog.getByTestId('feedback-close').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(submit).toBeFocused();

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('validasi klien menampilkan galat per field tanpa mengirim permintaan', async ({
  page
}) => {
  let requests = 0;
  await page.route('**/api/v1/feedback', async (route) => {
    requests += 1;
    await fulfillJson(route, { id: 'tidak-dipakai', status: 'received' }, 201);
  });

  const { dialog } = await openFeedback(page);
  const submit = dialog.locator('button[type="submit"]');
  const message = dialog.getByLabel('Pesan');

  await submit.click();
  await expect(dialog.getByTestId('feedback-error')).toContainText(
    'Periksa kembali isian yang ditandai.'
  );
  await expect(dialog.getByTestId('feedback-message-error')).toHaveText(
    'Tulis pesan terlebih dahulu.'
  );
  await expect(message).toBeFocused();

  await message.fill('a'.repeat(1001));
  await expect(dialog.getByTestId('feedback-message-counter')).toHaveText('1001/1000');
  await submit.click();
  await expect(dialog.getByTestId('feedback-message-error')).toHaveText(
    'Pesan maksimal 1000 karakter.'
  );

  await message.fill('Pesan yang valid');
  await dialog.getByLabel('Kontak (opsional)').fill('c'.repeat(201));
  await dialog.getByLabel('Referensi media (opsional)').fill('m'.repeat(201));
  await submit.click();
  await expect(dialog.getByTestId('feedback-contact-error')).toHaveText(
    'Kontak maksimal 200 karakter.'
  );
  await expect(dialog.getByTestId('feedback-media-error')).toHaveText(
    'Referensi media maksimal 200 karakter.'
  );
  await expect(dialog.getByTestId('feedback-message-error')).toHaveCount(0);
  expect(requests).toBe(0);

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

test('galat validasi server 422 dipetakan ke field tanpa menampilkan nilai kiriman', async ({
  page
}) => {
  await page.route('**/api/v1/feedback', (route) =>
    fulfillJson(
      route,
      {
        error: {
          code: 'validation_failed',
          message: 'Periksa kembali isianmu.',
          details: {
            fields: {
              message: 'too_long',
              contact: 'too_long',
              media_reference: 'invalid'
            }
          }
        }
      },
      422
    )
  );

  const { dialog } = await openFeedback(page);
  await dialog.getByLabel('Pesan').fill('Pesan uji 422');
  await dialog.getByLabel('Kontak (opsional)').fill('@uji');
  await dialog.getByLabel('Referensi media (opsional)').fill('GIF');
  await dialog.locator('button[type="submit"]').click();

  await expect(dialog.getByTestId('feedback-message-error')).toHaveText(
    'Pesan maksimal 1000 karakter.'
  );
  await expect(dialog.getByTestId('feedback-contact-error')).toHaveText(
    'Kontak maksimal 200 karakter.'
  );
  await expect(dialog.getByTestId('feedback-media-error')).toHaveText(
    'Referensi media memuat karakter yang tidak didukung.'
  );
  await expect(dialog.getByLabel('Pesan')).toBeFocused();
  await expect(dialog.locator('button[type="submit"]')).toHaveText('Kirim masukan');
  await expect(dialog).not.toContainText('@uji');
});

test('pengiriman sukses menampilkan keadaan mengirim, memakai JSON bersih, dan mereset formulir', async ({
  page
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markSeen!: () => void;
  const seen = new Promise<void>((resolve) => {
    markSeen = resolve;
  });
  let capturedMethod = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: string | null = null;

  await page.route('**/api/v1/feedback', async (route) => {
    const request = route.request();
    capturedMethod = request.method();
    capturedHeaders = request.headers();
    capturedBody = request.postData();
    markSeen();
    await gate;
    await fulfillJson(route, { id: '6f1c2c02-8a86-4f5b-9d3e-4a9dc7a1e2b4', status: 'received' }, 201);
  });

  const { trigger, dialog } = await openFeedback(page);
  await dialog.getByRole('radio', { name: 'Lapor bug', exact: true }).check();
  await dialog.getByLabel('Pesan').fill('  Tulisan bawah sulit dibaca 😀  ');
  await dialog.getByLabel('Kontak (opsional)').fill('  @tama  ');
  await dialog
    .getByLabel('Referensi media (opsional)')
    .fill('  desain klasik-kertas, GIF  ');

  const submit = dialog.locator('button[type="submit"]');
  await submit.click();
  await seen;

  await expect(submit).toBeDisabled();
  await expect(submit).toHaveText('Mengirim…');
  expect(capturedMethod).toBe('POST');
  expect(capturedHeaders['content-type']).toBe('application/json');
  expect(capturedHeaders.accept).toBe('application/json');
  expect(JSON.parse(capturedBody ?? '')).toEqual({
    category: 'bug',
    message: 'Tulisan bawah sulit dibaca 😀',
    contact: '@tama',
    media_reference: 'desain klasik-kertas, GIF'
  });
  expect(capturedBody).not.toContain('file');
  expect(capturedBody).not.toContain('multipart');

  release();

  const success = dialog.getByTestId('feedback-success');
  await expect(success).toBeVisible();
  await expect(success).toContainText('Terima kasih. Masukanmu sudah kami terima.');
  await expect(dialog.getByRole('heading', { name: 'Masukan terkirim' })).toBeVisible();
  await expect(dialog.getByTestId('feedback-success-close')).toBeFocused();

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  await dialog.getByTestId('feedback-success-close').click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Saran', exact: true })).toBeChecked();
  await expect(dialog.getByLabel('Pesan')).toHaveValue('');
  await expect(dialog.getByTestId('feedback-message-counter')).toHaveText('0/1000');
  await expect(dialog.getByLabel('Kontak (opsional)')).toHaveValue('');
  await expect(dialog.getByLabel('Referensi media (opsional)')).toHaveValue('');
  await expect(dialog.locator('button[type="submit"]')).toHaveText('Kirim masukan');
});

test('batas laju 429 menampilkan waktu tunggu Retry-After', async ({ page }) => {
  await page.route('**/api/v1/feedback', (route) =>
    fulfillJson(
      route,
      {
        error: {
          code: 'rate_limited',
          message: 'Terlalu banyak permintaan.',
          details: {}
        }
      },
      429,
      { 'Retry-After': '125' }
    )
  );

  const { dialog } = await openFeedback(page);
  await dialog.getByLabel('Pesan').fill('Pesan uji batas laju');
  await dialog.locator('button[type="submit"]').click();

  await expect(dialog.getByTestId('feedback-error')).toContainText(
    'Terlalu banyak masukan. Coba lagi dalam 125 detik.'
  );
  await expect(dialog.locator('button[type="submit"]')).toHaveText('Kirim masukan');
  await expect(dialog.getByLabel('Pesan')).toHaveValue('Pesan uji batas laju');
});

test('galat jaringan dan server menawarkan Coba lagi sampai berhasil', async ({
  page
}) => {
  let calls = 0;
  await page.route('**/api/v1/feedback', async (route) => {
    calls += 1;
    if (calls === 1) {
      await route.abort('failed');
      return;
    }
    if (calls === 2) {
      await fulfillJson(
        route,
        {
          error: {
            code: 'feedback_unavailable',
            message: 'Masukan belum dapat disimpan.',
            details: {}
          }
        },
        503
      );
      return;
    }
    await fulfillJson(route, { id: 'retry-ok', status: 'received' }, 201);
  });

  const { dialog } = await openFeedback(page);
  await dialog.getByLabel('Pesan').fill('Pesan uji coba lagi');
  await dialog.locator('button[type="submit"]').click();

  await expect(dialog.getByTestId('feedback-error')).toContainText(
    'Masukan belum terkirim karena koneksi bermasalah.'
  );
  const retry = dialog.getByRole('button', { name: 'Coba lagi', exact: true });
  await expect(retry).toBeVisible();
  await retry.click();

  await expect(dialog.getByTestId('feedback-error')).toContainText(
    'Masukan belum dapat disimpan saat ini.'
  );
  await expect(retry).toBeVisible();
  await retry.click();

  await expect(dialog.getByTestId('feedback-success')).toBeVisible();
  expect(calls).toBe(3);
});
