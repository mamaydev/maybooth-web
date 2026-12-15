import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { readCanvasPixel } from './support/canvas';

const BACKGROUND = [255, 244, 230, 255];
const FRAME_1 = [214, 69, 69, 255];
const FRAME_2 = [42, 157, 143, 255];
const FRAME_3 = [48, 86, 166, 255];

test('merender fixture awal sesuai piksel yang ditetapkan', async ({ page }, testInfo) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Render strip');
  const canvas = page.getByTestId('strip-canvas');
  await expect(canvas).toHaveAttribute('width', '120');
  await expect(canvas).toHaveAttribute('height', '240');

  await expect.poll(() => readCanvasPixel(page, 0, 0)).toEqual(BACKGROUND);
  await expect.poll(() => readCanvasPixel(page, 24, 75)).toEqual(BACKGROUND);
  await expect.poll(() => readCanvasPixel(page, 24, 24)).toEqual(FRAME_1);
  await expect.poll(() => readCanvasPixel(page, 24, 96)).toEqual(FRAME_2);
  await expect.poll(() => readCanvasPixel(page, 24, 168)).toEqual(FRAME_3);
  await expect.poll(() => readCanvasPixel(page, 15, 24)).toEqual(FRAME_1);

  await expect(page.getByTestId('render-status')).toContainText(
    'Menampilkan s0-strip pada kanvas 120 × 240 piksel.'
  );

  await page.screenshot({ path: testInfo.outputPath('s0-strip.png'), fullPage: true });
});

test('varian offset mengubah render tanpa mengubah renderer', async ({ page }, testInfo) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Tampilkan varian offset' }).click();

  await expect(page.getByTestId('render-status')).toContainText(
    'Menampilkan s0-strip-offset pada kanvas 120 × 240 piksel.'
  );
  await expect
    .poll(() => page.getByTestId('strip-canvas').getAttribute('data-privacy-marker'))
    .toBe('S0_SYNTHETIC_MEDIA_MARKER_7f3a');

  await expect.poll(() => readCanvasPixel(page, 15, 24)).toEqual(BACKGROUND);
  await expect.poll(() => readCanvasPixel(page, 24, 24)).toEqual(FRAME_1);
  await expect.poll(() => readCanvasPixel(page, 24, 96)).toEqual(FRAME_2);
  await expect.poll(() => readCanvasPixel(page, 24, 168)).toEqual(FRAME_3);

  await page.screenshot({ path: testInfo.outputPath('s0-strip-offset.png'), fullPage: true });
});

test('kontrol dapat dicapai dan diaktifkan dengan papan ketik', async ({ page }) => {
  await page.goto('/');

  const initialButton = page.getByRole('button', { name: 'Tampilkan strip awal' });
  const offsetButton = page.getByRole('button', { name: 'Tampilkan varian offset' });

  await page.keyboard.press('Tab');
  await expect(initialButton).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(offsetButton).toBeFocused();

  const outlineStyle = await offsetButton.evaluate((element) => {
    return window.getComputedStyle(element).outlineStyle;
  });
  expect(outlineStyle).not.toBe('none');

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('render-status')).toContainText('s0-strip-offset');
});

test('tidak ada pelanggaran aksesibilitas kritis pada halaman demo', async ({ page }) => {
  await page.goto('/');

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');

  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});
