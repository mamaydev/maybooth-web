import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

import {
  backdropSpecs,
  filterSpecs,
  paperSpecs
} from '../../src/lib/renderer/looks';
import {
  canvasSignature,
  compareCanvasToPng,
  readCanvasPixel
} from './support/pixels';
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

const FOUR_PHOTOS = ['valid-1.png', 'valid-2.png', 'valid-3.png', 'valid-4.png'];
const THREE_PHOTOS = FOUR_PHOTOS.slice(0, 3);

function hexToRgb(hex: string): number[] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16)
  ];
}

async function uploadPortraits(page: Page, count: number): Promise<void> {
  const buffer = await syntheticPortraitBuffer(page);
  await uploadBuffers(
    page,
    Array.from({ length: count }, (_, index) => ({
      name: `potret-sintetis-${index + 1}.png`,
      mimeType: 'image/png',
      buffer
    }))
  );
}

test('CP-09 inventaris 4 warna kertas pada 4 foto', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, FOUR_PHOTOS);
  const canvas = await waitForStrip(page);
  await selectDesign(page, 'polaroid-mini');

  const picker = page.getByTestId('paper-picker');
  await expect(picker.getByRole('button')).toHaveCount(paperSpecs.length + 1);

  const records: Array<{ id: string; pixel: number[] }> = [];
  const initial = await readCanvasPixel(canvas, 450, 50);
  expect(initial.slice(0, 3)).toEqual(hexToRgb('#FFFDF8'));

  for (const paper of paperSpecs) {
    await selectPaper(page, paper.id);
    const pixel = await readCanvasPixel(canvas, 450, 50);
    records.push({ id: paper.id, pixel });
    expect(pixel.slice(0, 3), paper.id).toEqual(hexToRgb(paper.color));
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-09-paper-${paper.id}-4.png`) });
  }

  await selectPaper(page, null);
  const restored = await readCanvasPixel(canvas, 450, 50);
  expect(restored.slice(0, 3)).toEqual(hexToRgb('#FFFDF8'));

  fs.writeFileSync(
    testInfo.outputPath('cp-09-papers-4.json'),
    `${JSON.stringify(records, null, 2)}\n`
  );
});

test('CP-09 inventaris 4 warna kertas pada 3 foto', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, THREE_PHOTOS);
  const canvas = await waitForStrip(page);
  await selectDesign(page, 'polaroid-mini');

  for (const paper of paperSpecs) {
    await selectPaper(page, paper.id);
    const pixel = await readCanvasPixel(canvas, 450, 50);
    expect(pixel.slice(0, 3), paper.id).toEqual(hexToRgb(paper.color));
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-09-paper-${paper.id}-3.png`) });
  }
});

test('CP-09 matriks 8 filter pada 3 foto', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, THREE_PHOTOS);
  const canvas = await waitForStrip(page);
  await selectDesign(page, 'polaroid-mini');

  const records: Array<{
    id: string;
    filterMs: number;
    signature: { hash: number; red: number; green: number; blue: number };
  }> = [];

  for (const filter of filterSpecs) {
    if (filter.id !== 'asli') {
      await selectFilter(page, filter.id);
    }
    const filterMs = Number(await canvas.getAttribute('data-filter-ms'));
    const signature = await canvasSignature(canvas);
    records.push({ id: filter.id, filterMs, signature });
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-09-filter-${filter.id}-3.png`) });
  }

  expect(new Set(records.map((record) => record.signature.hash)).size).toBe(
    filterSpecs.length
  );

  fs.writeFileSync(
    testInfo.outputPath('cp-09-filters-3.json'),
    `${JSON.stringify(records, null, 2)}\n`
  );
});

test('CP-09 matriks 8 filter pada 4 foto', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, FOUR_PHOTOS);
  const canvas = await waitForStrip(page);
  await selectDesign(page, 'polaroid-mini');

  const filterPicker = page.getByTestId('filter-picker');
  await expect(filterPicker.getByRole('button')).toHaveCount(filterSpecs.length);

  const records: Array<{
    id: string;
    filterMs: number;
    signature: { hash: number; red: number; green: number; blue: number };
  }> = [];

  for (const filter of filterSpecs) {
    if (filter.id !== 'asli') {
      await selectFilter(page, filter.id);
    }
    const filterMs = Number(await canvas.getAttribute('data-filter-ms'));
    const signature = await canvasSignature(canvas);
    records.push({ id: filter.id, filterMs, signature });
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-09-filter-${filter.id}-4.png`) });
  }

  expect(new Set(records.map((record) => record.signature.hash)).size).toBe(
    filterSpecs.length
  );
  expect(records[0]?.signature.hash).not.toBe(records[1]?.signature.hash);

  fs.writeFileSync(
    testInfo.outputPath('cp-09-filters-4.json'),
    `${JSON.stringify(records, null, 2)}\n`
  );
});

test('AC-16 paritas warna, filter, dan latar pada PNG', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPortraits(page, 4);
  const canvas = await waitForStrip(page);
  await selectPaper(page, 'kertas-krem');
  await selectFilter(page, 'sepia');

  const filterParity = await compareCanvasToPng(canvas);
  await selectBackdrop(page, 'latar-krem');
  await expect(canvas).toHaveAttribute('data-backdrop-status', 'ready');
  const backdropParity = await compareCanvasToPng(canvas);
  await selectBackdrop(page, null);
  await selectFilter(page, 'mono');
  const fallbackParity = await compareCanvasToPng(canvas);

  fs.writeFileSync(
    testInfo.outputPath('cp-09-parity.json'),
    `${JSON.stringify({ filterParity, backdropParity, fallbackParity }, null, 2)}\n`
  );

  for (const parity of [filterParity, backdropParity, fallbackParity]) {
    expect(parity.width).toBe(900);
    expect(parity.height).toBe(2700);
    expect(parity.differing).toBe(0);
    expect(parity.maxChannelDelta).toBe(0);
  }
});

test('CP-10 12 latar aktif dan nonaktif pada 4 foto', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await openUploadBooth(page);
  await uploadPortraits(page, 4);
  const canvas = await waitForStrip(page);
  await selectDesign(page, 'klasik-kertas');

  await selectBackdrop(page, null);
  const offPixel = await readCanvasPixel(canvas, 100, 150);
  const records: Array<{
    id: string;
    pixel: number[];
    signature: { hash: number; red: number; green: number; blue: number };
  }> = [];

  for (const backdrop of backdropSpecs) {
    await selectBackdrop(page, backdrop.id);
    await expect(canvas).toHaveAttribute('data-backdrop-status', 'ready');
    const pixel = await readCanvasPixel(canvas, 100, 150);
    const signature = await canvasSignature(canvas);
    expect(pixel, backdrop.id).not.toEqual(offPixel);
    records.push({ id: backdrop.id, pixel, signature });
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-10-${backdrop.id}-4.png`) });
  }

  await selectBackdrop(page, null);
  await page
    .getByTestId('strip-studio')
    .screenshot({ path: testInfo.outputPath('cp-10-off-4.png') });

  expect(new Set(records.map((record) => record.signature.hash)).size).toBeGreaterThanOrEqual(10);
  fs.writeFileSync(
    testInfo.outputPath('cp-10-backdrops-4.json'),
    `${JSON.stringify(records, null, 2)}\n`
  );

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((violation) => violation.impact === 'critical')).toEqual([]);
});

test('CP-10 12 latar aktif dan nonaktif pada 3 foto', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await openUploadBooth(page);
  await uploadPortraits(page, 3);
  const canvas = await waitForStrip(page);

  await selectBackdrop(page, null);
  const offPixel = await readCanvasPixel(canvas, 100, 120);

  for (const backdrop of backdropSpecs) {
    await selectBackdrop(page, backdrop.id);
    await expect(canvas).toHaveAttribute('data-backdrop-status', 'ready');
    const pixel = await readCanvasPixel(canvas, 100, 120);
    expect(pixel, backdrop.id).not.toEqual(offPixel);
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-10-${backdrop.id}-3.png`) });
  }
});

test('CP-11 model hilang memakai fallback lalu dapat dicoba lagi', async ({
  page
}, testInfo) => {
  test.setTimeout(120_000);
  await page.route('**/models/selfie_segmenter.tflite', (route) => route.abort());
  await openUploadBooth(page);
  await uploadPortraits(page, 3);
  const canvas = await waitForStrip(page);

  await selectBackdrop(page, 'latar-krem');
  await expect(canvas).toHaveAttribute('data-backdrop-status', 'failed');
  await expect(page.getByText(/Latar gagal diproses/)).toBeVisible();
  const fallbackParity = await compareCanvasToPng(canvas);
  expect(fallbackParity.differing).toBe(0);
  await page
    .getByTestId('strip-studio')
    .screenshot({ path: testInfo.outputPath('cp-11-model-missing.png') });

  await page.unroute('**/models/selfie_segmenter.tflite');
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(canvas).toHaveAttribute('data-backdrop-status', 'ready', {
    timeout: 60_000
  });
  await page
    .getByTestId('strip-studio')
    .screenshot({ path: testInfo.outputPath('cp-11-model-retry.png') });

  fs.writeFileSync(
    testInfo.outputPath('cp-11-fallback.json'),
    `${JSON.stringify({ fallbackParity, recovered: true }, null, 2)}\n`
  );
});

test('CP-11 WASM hilang memakai fallback', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.route('**/mediapipe/wasm/**', (route) => route.abort());
  await openUploadBooth(page);
  await uploadPortraits(page, 3);
  const canvas = await waitForStrip(page);

  await selectBackdrop(page, 'latar-krem');
  await expect(canvas).toHaveAttribute('data-backdrop-status', 'failed');
  await expect(page.getByText(/Latar gagal diproses/)).toBeVisible();
  await page
    .getByTestId('strip-studio')
    .screenshot({ path: testInfo.outputPath('cp-11-wasm-missing.png') });
});

test('CP-11 mask kosong memakai foto asli tanpa latar', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await openUploadBooth(page);
  await uploadPhotos(page, FOUR_PHOTOS);
  const canvas = await waitForStrip(page);

  await selectBackdrop(page, 'latar-krem');
  await expect(canvas).toHaveAttribute('data-backdrop-status', 'failed');
  await expect(page.getByText(/Latar gagal diproses/)).toBeVisible();
  await page
    .getByTestId('strip-studio')
    .screenshot({ path: testInfo.outputPath('cp-11-empty-mask.png') });
});

test('AC-17 ganti warna dan filter tidak mengambil ulang foto', async ({ page }) => {
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const original = media.getUserMedia.bind(media);
    let calls = 0;
    Object.defineProperty(window, '__gumCalls', { get: () => calls });
    media.getUserMedia = (...args: Parameters<MediaDevices['getUserMedia']>) => {
      calls += 1;
      return original(...args);
    };
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await page.getByRole('button', { name: 'Aktifkan kamera' }).click();
  await expect(page.getByLabel('Pratinjau kamera langsung')).toBeVisible();

  for (let index = 0; index < 3; index += 1) {
    await page.getByRole('button', { name: 'Ambil satu foto' }).click();
    await expect(page.getByTestId(`frame-${index}`)).toHaveAttribute('data-filled', 'true');
  }

  const canvas = await waitForStrip(page);
  const callsBefore = await page.evaluate(
    () => (window as unknown as { __gumCalls: number }).__gumCalls
  );
  const namesBefore = await page.locator('[data-filled="true"]').allTextContents();

  await selectPaper(page, 'kertas-krem');
  await selectFilter(page, 'sepia');
  await selectDesign(page, 'bingkai-daun');

  const callsAfter = await page.evaluate(
    () => (window as unknown as { __gumCalls: number }).__gumCalls
  );
  expect(callsAfter).toBe(callsBefore);
  await expect(page.locator('[data-filled="true"]')).toHaveCount(3);
  expect(await page.locator('[data-filled="true"]').allTextContents()).toEqual(
    namesBefore
  );
  await expect(canvas).toHaveAttribute('data-design-id', 'bingkai-daun');
});

test('AC-19 waktu filter memenuhi median 150 ms', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await openUploadBooth(page);
  await uploadPhotos(page, FOUR_PHOTOS);
  const canvas = await waitForStrip(page);

  const transforms = filterSpecs.filter((filter) => filter.id !== 'asli');
  const durations: number[] = [];
  for (let index = 0; index < 15; index += 1) {
    const filter = transforms[index % transforms.length];
    if (!filter) {
      throw new Error('Filter transform tidak tersedia.');
    }
    await selectFilter(page, filter.id);
    durations.push(Number(await canvas.getAttribute('data-filter-ms')));
  }

  const warmup = durations.slice(0, 5);
  const samples = durations.slice(5);
  const sorted = [...samples].sort((left, right) => left - right);
  const median = ((sorted[4] ?? 0) + (sorted[5] ?? 0)) / 2;
  const p95 = sorted[9] ?? 0;
  const result = {
    profile: 'P-02',
    viewport: '1280x900',
    canvas: '900x2700',
    filterSource: '600x800',
    frames: 4,
    warmup,
    samples,
    min: sorted[0] ?? 0,
    median,
    p95,
    thresholdMedian: 150
  };

  fs.writeFileSync(
    testInfo.outputPath('cp-09-filter-durations.json'),
    `${JSON.stringify(result, null, 2)}\n`
  );

  expect(samples).toHaveLength(10);
  expect(median).toBeLessThanOrEqual(150);
});
