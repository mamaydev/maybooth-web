import { expect, type Locator, type Page } from '@playwright/test';
import path from 'node:path';

export function fixturePath(name: string): string {
  return path.resolve('tests/e2e/fixtures', name);
}

export async function openUploadBooth(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Booth unggah');
}

export async function uploadPhotos(page: Page, names: string[]): Promise<void> {
  await page.getByTestId('upload-input').setInputFiles(names.map(fixturePath));
  await expect(page.locator('[data-filled="true"]')).toHaveCount(names.length);
}

export async function waitForStrip(page: Page): Promise<Locator> {
  const canvas = page.getByTestId('strip-preview-canvas');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('data-images-ready', 'true');
  await expect(canvas).toHaveAttribute('width', '900');
  await expect(canvas).toHaveAttribute('height', '2700');
  return canvas;
}

async function renderSequence(canvas: Locator): Promise<number> {
  return Number((await canvas.getAttribute('data-render-seq')) ?? 0);
}

export async function selectDesign(page: Page, id: string): Promise<Locator> {
  const canvas = page.getByTestId('strip-preview-canvas');
  const button = page.getByTestId(`design-${id}`);

  if ((await button.getAttribute('aria-pressed')) === 'true') {
    return canvas;
  }

  const before = await renderSequence(canvas);
  await button.click();
  await expect.poll(() => renderSequence(canvas)).toBeGreaterThan(before);
  await expect(canvas).toHaveAttribute('data-design-id', id);
  return canvas;
}
