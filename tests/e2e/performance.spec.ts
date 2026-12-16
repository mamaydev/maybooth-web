import { expect, test } from '@playwright/test';
import fs from 'node:fs';

import { designCases } from './support/designs';
import {
  openUploadBooth,
  selectDesign,
  uploadPhotos,
  waitForStrip
} from './support/strip';

test('AC-14 render pratinjau memenuhi median 100 ms', async ({ page }, testInfo) => {
  test.setTimeout(60_000);

  await openUploadBooth(page);
  await uploadPhotos(page, ['valid-1.png', 'valid-2.png', 'valid-3.png', 'valid-4.png']);
  const canvas = await waitForStrip(page);

  const candidates = designCases
    .filter((design) => design.id !== 'klasik-kertas')
    .map((design) => design.id);
  const durations: number[] = [];

  for (let index = 0; index < 15; index += 1) {
    const id = candidates[index % candidates.length];
    if (!id) {
      throw new Error('Katalog desain tidak cukup untuk pengukuran.');
    }
    await selectDesign(page, id);
    const raw = await canvas.getAttribute('data-render-ms');
    durations.push(Number(raw));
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
    warmup,
    samples,
    min: sorted[0] ?? 0,
    median,
    p95,
    thresholdMedian: 100
  };

  fs.writeFileSync(
    testInfo.outputPath('cp-07-render-durations.json'),
    `${JSON.stringify(result, null, 2)}\n`
  );

  expect(samples).toHaveLength(10);
  expect(median).toBeLessThanOrEqual(100);
});
