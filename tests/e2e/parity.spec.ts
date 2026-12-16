import { expect, test } from '@playwright/test';
import fs from 'node:fs';

import { compareCanvasToPng } from './support/pixels';
import {
  openUploadBooth,
  selectDesign,
  uploadPhotos,
  waitForStrip
} from './support/strip';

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
