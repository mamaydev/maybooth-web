import { expect, test, type Locator } from '@playwright/test';
import fs from 'node:fs';

import {
  openUploadBooth,
  selectDesign,
  uploadPhotos,
  waitForStrip
} from './support/strip';

interface PixelDiff {
  width: number;
  height: number;
  differing: number;
  maxChannelDelta: number;
  pngBytes: number;
}

async function compareCanvasToPng(canvas: Locator): Promise<PixelDiff> {
  return canvas.evaluate(async (element) => {
    const source = element as HTMLCanvasElement;
    const context = source.getContext('2d');
    if (!context) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }

    const before = context.getImageData(0, 0, source.width, source.height).data;
    const blob = await new Promise<Blob | null>((resolve) => {
      source.toBlob(resolve, 'image/png');
    });
    if (!blob) {
      throw new Error('PNG tidak dapat dibuat dari kanvas.');
    }

    const bitmap = await createImageBitmap(blob);
    const decoded = document.createElement('canvas');
    decoded.width = source.width;
    decoded.height = source.height;
    const decodedContext = decoded.getContext('2d');
    if (!decodedContext) {
      throw new Error('Konteks Canvas 2D untuk hasil dekode tidak tersedia.');
    }
    decodedContext.drawImage(bitmap, 0, 0);
    const after = decodedContext.getImageData(0, 0, source.width, source.height).data;

    let differing = 0;
    let maxChannelDelta = 0;
    for (let offset = 0; offset < before.length; offset += 4) {
      let delta = 0;
      for (let channel = 0; channel < 4; channel += 1) {
        delta = Math.max(
          delta,
          Math.abs((before[offset + channel] ?? 0) - (after[offset + channel] ?? 0))
        );
      }
      if (delta > 0) {
        differing += 1;
        maxChannelDelta = Math.max(maxChannelDelta, delta);
      }
    }

    return {
      width: source.width,
      height: source.height,
      differing,
      maxChannelDelta,
      pngBytes: blob.size
    };
  });
}

test('CP-07 pratinjau 4 foto identik dengan PNG kanonik', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, ['valid-1.png', 'valid-2.png', 'valid-3.png', 'valid-4.png']);
  const canvas = await waitForStrip(page);
  await selectDesign(page, 'sudut-krem');

  const result = await compareCanvasToPng(canvas);
  fs.writeFileSync(
    testInfo.outputPath('cp-07-pixel-diff-4.json'),
    `${JSON.stringify(result, null, 2)}\n`
  );

  expect(result.width).toBe(900);
  expect(result.height).toBe(2700);
  expect(result.differing).toBe(0);
  expect(result.maxChannelDelta).toBe(0);
});

test('CP-07 pratinjau 3 foto identik dengan PNG kanonik', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, ['valid-1.png', 'valid-2.png', 'valid-3.png']);
  const canvas = await waitForStrip(page);
  await selectDesign(page, 'film-perak');

  const result = await compareCanvasToPng(canvas);
  fs.writeFileSync(
    testInfo.outputPath('cp-07-pixel-diff-3.json'),
    `${JSON.stringify(result, null, 2)}\n`
  );

  expect(result.width).toBe(900);
  expect(result.height).toBe(2700);
  expect(result.differing).toBe(0);
  expect(result.maxChannelDelta).toBe(0);
});
