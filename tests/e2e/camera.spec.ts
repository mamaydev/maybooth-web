import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function openCamera(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await page.getByRole('button', { name: 'Aktifkan kamera' }).click();
  await expect(page.getByLabel('Pratinjau kamera langsung')).toBeVisible();
}

test('jepretan tunggal menambah satu frame', async ({ page }) => {
  await openCamera(page);

  await page.getByRole('button', { name: 'Ambil satu foto' }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');
  await expect(page.getByTestId('frame-1')).toHaveAttribute('data-filled', 'false');
});

test('capture 4 foto berurutan dengan timer 3 detik', async ({ page }, testInfo) => {
  await page.clock.install();
  await openCamera(page);

  await page.getByRole('button', { name: 'Ambil 4 foto' }).click();
  const countdown = page.getByTestId('countdown');
  await expect(countdown).toContainText('3');
  await expect(countdown).toContainText('Foto 1 dari 4');

  for (let index = 0; index < 4; index += 1) {
    await page.clock.runFor(3000);
    await expect(page.getByTestId(`frame-${index}`)).toHaveAttribute(
      'data-filled',
      'true'
    );
  }

  await expect(page.getByText('4 foto selesai diambil.')).toBeVisible();
  await expect(page.locator('[data-filled="true"]')).toHaveCount(4);

  await page.screenshot({ path: testInfo.outputPath('cp-03-capture-4.png'), fullPage: true });
});

test('capture 3 foto mengikuti pilihan jumlah', async ({ page }) => {
  await page.clock.install();
  await openCamera(page);

  await page.getByRole('button', { name: '3 foto' }).click();
  await page.getByRole('button', { name: 'Ambil 3 foto' }).click();

  for (let index = 0; index < 3; index += 1) {
    await page.clock.runFor(3000);
    await expect(page.getByTestId(`frame-${index}`)).toHaveAttribute(
      'data-filled',
      'true'
    );
  }

  await expect(page.locator('[data-filled="true"]')).toHaveCount(3);
  await expect(page.getByTestId('frame-3')).toHaveCount(0);
});

test('timer 5 detik dan 10 detik berjalan sebelum jepretan', async ({ page }) => {
  await page.clock.install();
  await openCamera(page);

  await page.getByRole('button', { name: '5 detik' }).click();
  await page.getByRole('button', { name: 'Ambil 4 foto' }).click();
  await expect(page.getByTestId('countdown')).toContainText('5');
  await page.clock.runFor(1000);
  await expect(page.getByTestId('countdown')).toContainText('4');
  await page.clock.runFor(4000);
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');

  await page.getByRole('button', { name: 'Batal' }).click();
  await page.getByRole('button', { name: '10 detik' }).click();
  await page.getByRole('button', { name: 'Ambil 3 foto' }).click();
  await expect(page.getByTestId('countdown')).toContainText('10');
  await page.clock.runFor(10000);
  await expect(page.getByTestId('frame-1')).toHaveAttribute('data-filled', 'true');
  await page.getByRole('button', { name: 'Batal' }).click();
});

test('cermin dan ganti kamera mengubah pengaturan sesi', async ({ page }) => {
  await openCamera(page);

  const mirror = page.getByRole('button', { name: 'Cermin aktif' });
  await expect(mirror).toHaveAttribute('aria-pressed', 'true');
  await mirror.click();
  await expect(page.getByRole('button', { name: 'Cermin nonaktif' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );

  await expect(page.getByText('Kamera depan')).toBeVisible();
  await page.getByRole('button', { name: 'Ganti kamera' }).click();
  await expect(page.getByText(/Kamera (depan|belakang)/)).toBeVisible();
});

test('batal di tengah countdown mempertahankan frame yang sudah jadi', async ({
  page
}, testInfo) => {
  await page.clock.install();
  await openCamera(page);

  await page.getByRole('button', { name: 'Ambil 4 foto' }).click();
  await page.clock.runFor(3000);
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');

  await page.getByRole('button', { name: 'Batal' }).click();
  await page.clock.runFor(10000);

  await expect(page.locator('[data-filled="true"]')).toHaveCount(1);
  await expect(page.getByText('Pengambilan dibatalkan.')).toBeVisible();

  await page.screenshot({ path: testInfo.outputPath('cp-05-cancel.png'), fullPage: true });
});

test('suara dapat diubah dan bertahan selama sesi', async ({ page }) => {
  await openCamera(page);

  await page.getByRole('button', { name: 'Suara aktif' }).click();
  await expect(page.getByRole('button', { name: 'Suara nonaktif' })).toBeVisible();

  await page.getByRole('button', { name: 'Ambil satu foto' }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');
  await expect(page.getByRole('button', { name: 'Suara nonaktif' })).toBeVisible();

  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Suara nonaktif' })).toBeVisible();
});

test('reload mengosongkan sesi dan kembali ke pilihan mode', async ({ page }) => {
  await openCamera(page);
  await page.getByRole('button', { name: 'Ambil satu foto' }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');
  await expect(
    page.getByText('Muat ulang halaman akan mengosongkan sesi ini.')
  ).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pilih mode');

  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'false');
});

test('tidak ada pelanggaran aksesibilitas kritis pada booth kamera', async ({ page }) => {
  await openCamera(page);
  await page.getByRole('button', { name: 'Ambil satu foto' }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});
