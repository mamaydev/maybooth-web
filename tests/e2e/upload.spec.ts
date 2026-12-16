import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import path from 'node:path';

const fixture = (name: string): string => path.resolve('tests/e2e/fixtures', name);

async function openUpload(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth unggah');
}

async function upload(page: Page, paths: string[]): Promise<void> {
  await page.getByTestId('upload-input').setInputFiles(paths);
}

async function setRange(locator: Locator, value: number): Promise<void> {
  await locator.evaluate((element, next) => {
    const input = element as HTMLInputElement;
    input.value = String(next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

test('unggah 1 foto valid menampilkan satu frame', async ({ page }) => {
  await openUpload(page);
  await upload(page, [fixture('valid-1.png')]);

  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');
  await expect(page.getByTestId('frame-0')).toContainText('valid-1.png');
});

test('unggah 4 foto valid mengisi empat frame sesuai urutan', async ({ page }, testInfo) => {
  await openUpload(page);
  await upload(page, [
    fixture('valid-1.png'),
    fixture('valid-2.png'),
    fixture('valid-3.png'),
    fixture('valid-4.png')
  ]);

  for (const [index, name] of ['valid-1.png', 'valid-2.png', 'valid-3.png', 'valid-4.png'].entries()) {
    await expect(page.getByTestId(`frame-${index}`)).toHaveAttribute('data-filled', 'true');
    await expect(page.getByTestId(`frame-${index}`)).toContainText(name);
  }

  await page.screenshot({ path: testInfo.outputPath('cp-04-upload-4.png'), fullPage: true });
});

test('menolak tipe berkas yang tidak didukung', async ({ page }) => {
  await openUpload(page);
  await upload(page, [fixture('not-image.txt')]);

  await expect(page.getByRole('alert')).toContainText('tipe berkas tidak didukung');
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'false');
});

test('menolak berkas melebihi 20 MB', async ({ page }) => {
  await openUpload(page);
  await page.getByTestId('upload-input').setInputFiles({
    name: 'terlalu-besar.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(21 * 1024 * 1024)
  });

  await expect(page.getByRole('alert')).toContainText('ukuran melebihi 20 MB');
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'false');
});

test('menolak berkas melebihi jumlah empat foto', async ({ page }) => {
  await openUpload(page);
  await upload(page, [
    fixture('valid-1.png'),
    fixture('valid-2.png'),
    fixture('valid-3.png'),
    fixture('valid-4.png')
  ]);
  await expect(page.locator('[data-filled="true"]')).toHaveCount(4);

  await upload(page, [fixture('valid-1.png')]);
  await expect(page.getByRole('alert')).toContainText('melebihi batas 4 foto per sesi');
  await expect(page.locator('[data-filled="true"]')).toHaveCount(4);
});

test('menolak berkas yang gagal didekode', async ({ page }) => {
  await openUpload(page);
  await upload(page, [fixture('corrupt.jpg')]);

  await expect(page.getByRole('alert')).toContainText('tidak dapat dibaca sebagai gambar');
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'false');
});

test('menutup pemilih berkas tanpa memilih foto tidak mengubah sesi', async ({ page }) => {
  await openUpload(page);
  await page.getByTestId('upload-input').setInputFiles([]);

  await expect(page.locator('[data-filled="true"]')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('editor mengubah satu frame tanpa mengubah frame lain', async ({ page }, testInfo) => {
  await openUpload(page);
  await upload(page, [
    fixture('valid-1.png'),
    fixture('valid-2.png'),
    fixture('valid-3.png'),
    fixture('valid-4.png')
  ]);

  await page.getByTestId('frame-1').click();
  await expect(page.getByRole('heading', { name: 'Atur foto 2' })).toBeVisible();

  await setRange(page.getByTestId('zoom'), 2);
  await setRange(page.getByTestId('pan-x'), 30);
  await setRange(page.getByTestId('pan-y'), -20);

  const edited = page.getByTestId('frame-1').locator('img');
  await expect(edited).toHaveAttribute('style', /scale\(2\)/);
  await expect(edited).toHaveAttribute('style', /translate\(30%, -20%\)/);
  await expect(page.getByTestId('frame-0').locator('img')).toHaveAttribute(
    'style',
    /scale\(1\)/
  );
  await expect(page.getByTestId('frame-2').locator('img')).toHaveAttribute(
    'style',
    /scale\(1\)/
  );

  await page.getByTestId('replace-input').setInputFiles(fixture('valid-3.png'));
  await expect(page.getByTestId('frame-1')).toContainText('valid-3.png');
  await expect(page.getByTestId('frame-0')).toContainText('valid-1.png');
  await expect(page.getByTestId('frame-2')).toContainText('valid-3.png');

  await page.screenshot({ path: testInfo.outputPath('cp-04-editor.png'), fullPage: true });

  await page.getByRole('button', { name: 'Hapus foto' }).click();
  await expect(page.locator('[data-filled="true"]')).toHaveCount(3);
  await expect(page.getByTestId('frame-1')).toContainText('valid-3.png');
  await expect(page.getByTestId('frame-3')).toHaveAttribute('data-filled', 'false');
});

test('reset batal mempertahankan frame dan konfirmasi mengosongkan sesi', async ({
  page
}) => {
  await openUpload(page);
  await upload(page, [fixture('valid-1.png'), fixture('valid-2.png')]);
  await expect(page.locator('[data-filled="true"]')).toHaveCount(2);

  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await expect(page.getByRole('heading', { name: 'Reset sesi?' })).toBeVisible();
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(page.locator('[data-filled="true"]')).toHaveCount(2);

  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await page.getByRole('button', { name: 'Ya, reset' }).click();
  await expect(page.locator('[data-filled="true"]')).toHaveCount(0);
  await expect(page.getByText('Sesi direset.')).toBeVisible();

  const storage = await page.evaluate(async () => {
    const databases =
      typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
    return {
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      databases: databases.map((database) => database.name)
    };
  });
  expect(storage).toEqual({ local: [], session: [], databases: [] });
});

test('dialog reset dapat ditutup dengan Escape tanpa mengubah frame', async ({ page }) => {
  await openUpload(page);
  await upload(page, [fixture('valid-1.png')]);

  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await expect(page.getByRole('heading', { name: 'Reset sesi?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Reset sesi?' })).toBeHidden();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');
});

test('tidak ada pelanggaran aksesibilitas kritis pada booth unggah', async ({ page }) => {
  await openUpload(page);
  await upload(page, [fixture('valid-1.png')]);
  await page.getByTestId('frame-0').click();
  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await expect(page.getByRole('heading', { name: 'Reset sesi?' })).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});
