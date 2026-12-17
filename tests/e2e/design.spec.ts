import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { designCases } from './support/designs';
import {
  openUploadBooth,
  selectDesign,
  uploadPhotos,
  waitForStrip
} from './support/strip';

const FOUR_PHOTOS = ['valid-1.png', 'valid-2.png', 'valid-3.png', 'valid-4.png'];
const THREE_PHOTOS = FOUR_PHOTOS.slice(0, 3);

test('CP-06 inventaris 16 desain untuk 4 foto', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, FOUR_PHOTOS);
  const canvas = await waitForStrip(page);
  const picker = page.getByTestId('design-picker');

  await expect(picker.getByRole('button')).toHaveCount(designCases.length);
  await expect(picker.getByText('Baru', { exact: true })).toHaveCount(
    designCases.filter((design) => design.isNew).length
  );
  await expect(canvas).toHaveAttribute('data-design-id', 'klasik-kertas');
  await expect(canvas).toHaveAttribute('data-photo-count', '4');

  for (const design of designCases) {
    await expect(page.getByTestId(`design-${design.id}`)).toContainText(design.name);
    await selectDesign(page, design.id);
    await expect(canvas).toHaveAttribute('data-photo-count', '4');
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-06-${design.id}-4.png`) });
  }

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

test('CP-06/P-26 inventaris 16 desain untuk 3 foto', async ({ page }, testInfo) => {
  await openUploadBooth(page);
  await uploadPhotos(page, THREE_PHOTOS);
  const canvas = await waitForStrip(page);

  await expect(canvas).toHaveAttribute('data-photo-count', '3');
  await expect(page.getByTestId('frame-3')).toHaveAttribute('data-filled', 'false');

  for (const design of designCases) {
    await selectDesign(page, design.id);
    await expect(canvas).toHaveAttribute('data-photo-count', '3');
    await page
      .getByTestId('strip-studio')
      .screenshot({ path: testInfo.outputPath(`cp-06-${design.id}-3.png`) });
  }
});

test('AC-11 ganti desain mempertahankan frame dan urutannya', async ({ page }) => {
  await openUploadBooth(page);
  await uploadPhotos(page, FOUR_PHOTOS);
  const canvas = await waitForStrip(page);

  await selectDesign(page, 'film-perak');
  await expect(page.getByText('Desain Film Perak dipilih.')).toBeVisible();
  await expect(page.getByTestId('design-film-perak')).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  for (const [index, name] of FOUR_PHOTOS.entries()) {
    await expect(page.getByTestId(`frame-${index}`)).toHaveAttribute(
      'data-filled',
      'true'
    );
    await expect(page.getByTestId(`frame-${index}`)).toContainText(name);
  }

  await selectDesign(page, 'studio-hijau');
  await expect(page.getByText('Desain Studio Hijau dipilih.')).toBeVisible();
  await expect(page.getByTestId('design-studio-hijau')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByTestId('design-film-perak')).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  await expect(canvas).toHaveAttribute('data-design-id', 'studio-hijau');

  for (const [index, name] of FOUR_PHOTOS.entries()) {
    await expect(page.getByTestId(`frame-${index}`)).toContainText(name);
  }
});

test('pratinjau kosong memberi arahan sebelum foto cukup', async ({ page }) => {
  await openUploadBooth(page);
  await uploadPhotos(page, ['valid-1.png']);

  await expect(page.getByText('Ambil 3 atau 4 foto untuk melihat strip.')).toBeVisible();
  await expect(page.getByTestId('strip-preview-canvas')).toHaveCount(0);
  await expect(page.getByTestId('design-picker').getByRole('button')).toHaveCount(
    designCases.length
  );
});
