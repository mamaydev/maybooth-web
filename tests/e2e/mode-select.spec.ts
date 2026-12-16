import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function instrumentCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = { calls: 0 };
    (window as unknown as { __gumState: typeof state }).__gumState = state;
    const devices = navigator.mediaDevices;
    if (devices?.getUserMedia) {
      const original = devices.getUserMedia.bind(devices);
      Object.defineProperty(devices, 'getUserMedia', {
        configurable: true,
        value: (...args: Parameters<MediaDevices['getUserMedia']>) => {
          state.calls += 1;
          return original(...args);
        }
      });
    }
  });
}

async function stubCameraFailure(
  page: Page,
  kind: 'denied' | 'unavailable'
): Promise<void> {
  await page.addInitScript((failure) => {
    const state = { calls: 0 };
    (window as unknown as { __gumState: typeof state }).__gumState = state;
    const devices = navigator.mediaDevices;
    if (!devices) {
      return;
    }
    const name = failure === 'denied' ? 'NotAllowedError' : 'NotFoundError';
    Object.defineProperty(devices, 'getUserMedia', {
      configurable: true,
      value: () => {
        state.calls += 1;
        return Promise.reject(new DOMException('stub kamera', name));
      }
    });
  }, kind);
}

async function cameraCalls(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __gumState?: { calls: number } }).__gumState?.calls ?? 0
  );
}

test('halaman masuk menampilkan empat mode tanpa meminta kamera', async ({ page }) => {
  await instrumentCamera(page);
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pilih mode');
  await expect(page.getByRole('button', { name: 'Kamera', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Unggah', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Room', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Flipbook — Segera hadir' })).toBeDisabled();
  await expect(
    page.getByText(
      'Room mengirim satu foto tiap peserta ke server Maybooth hanya untuk menyusun strip bersama, lalu menghapusnya otomatis.'
    )
  ).toBeVisible();

  expect(await cameraCalls(page)).toBe(0);

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

test('kamera diminta setelah aksi dan penjelasan ditampilkan lebih dulu', async ({
  page
}) => {
  await instrumentCamera(page);
  await page.goto('/');

  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth kamera');
  await expect(
    page.getByRole('region', { name: 'Pratinjau kamera' }).getByText(
      'Aktifkan kamera untuk memotret. Foto di mode ini diproses di perangkatmu.'
    )
  ).toBeVisible();
  expect(await cameraCalls(page)).toBe(0);

  await page.getByRole('button', { name: 'Aktifkan kamera' }).click();
  await expect(page.getByLabel('Pratinjau kamera langsung')).toBeVisible();
  await expect(page.getByText('Kamera siap.', { exact: true })).toBeVisible();
  expect(await cameraCalls(page)).toBe(1);

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

test('izin ditolak menampilkan sebab dan dua jalan keluar', async ({ page }) => {
  await stubCameraFailure(page, 'denied');
  await page.goto('/');
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await page.getByRole('button', { name: 'Aktifkan kamera' }).click();

  await expect(page.getByRole('alert')).toContainText('Kamera belum diizinkan');
  await expect(page.getByRole('button', { name: 'Coba lagi' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unggah foto' })).toBeVisible();
  expect(await cameraCalls(page)).toBe(1);

  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('alert')).toContainText('Kamera belum diizinkan');
  expect(await cameraCalls(page)).toBe(2);

  await page.getByRole('button', { name: 'Unggah foto' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth unggah');
  await expect(page.getByRole('heading', { name: 'Unggah foto' })).toBeVisible();
});

test('kamera tidak tersedia menawarkan jalur unggah', async ({ page }) => {
  await stubCameraFailure(page, 'unavailable');
  await page.goto('/');
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await page.getByRole('button', { name: 'Aktifkan kamera' }).click();

  await expect(page.getByRole('alert')).toContainText('Kamera tidak tersedia');
  await page.getByRole('button', { name: 'Unggah foto' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth unggah');
});
