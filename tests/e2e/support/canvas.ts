import type { Page } from '@playwright/test';

export async function readCanvasPixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByTestId('strip-canvas').evaluate((element, point) => {
    const canvas = element as unknown as HTMLCanvasElement;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Konteks Canvas 2D tidak tersedia.');
    }
    return Array.from(context.getImageData(point.x, point.y, 1, 1).data);
  }, { x, y });
}
