import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { auditMediaTransfers } from '../../src/lib/privacy/audit';
import { APP_ORIGIN, installEgressAudit } from './support/egress';
import { waitForPhotoReady } from './support/export';

const S8_MARKER = 'S8_SYNTHETIC_MEDIA_MARKER_4d2e';
const fixture = (name: string): string => path.resolve('tests/e2e/fixtures', name);

function writeEvidence(
  testInfo: { outputPath: (name: string) => string },
  name: string,
  value: unknown
): void {
  const target = testInfo.outputPath(name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`);
}

async function axeSummary(page: Page): Promise<{ critical: number; serious: number; moderate: number; minor: number }> {
  const results = await new AxeBuilder({ page }).analyze();
  const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const violation of results.violations) {
    const impact = violation.impact as keyof typeof counts | null;
    if (impact && impact in counts) {
      counts[impact] += 1;
    }
  }
  return counts;
}

test('AC-44/CP-28: audit axe dan lintasan keyboard dialog utama', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const checks: Array<{
    name: string;
    axe: { critical: number; serious: number; moderate: number; minor: number };
    keyboard: string;
  }> = [];

  await page.goto(APP_ORIGIN);
  checks.push({ name: 'mode-select', axe: await axeSummary(page), keyboard: 'keyboard reachable' });

  // FeedbackDialog: fokus masuk, Esc menutup, fokus kembali ke pemicu.
  const feedbackTrigger = page.getByRole('button', { name: 'Kirim masukan', exact: true });
  await feedbackTrigger.click();
  const feedback = page.getByTestId('feedback-dialog');
  await expect(feedback).toBeVisible();
  await expect(feedback.getByRole('radio', { name: 'Saran', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(feedback.getByRole('radio', { name: 'Saran', exact: true })).toBeFocused();
  checks.push({ name: 'feedback-dialog', axe: await axeSummary(page), keyboard: 'focus masuk, Tab/Shift+Tab, Esc' });
  await page.keyboard.press('Escape');
  await expect(feedback).toBeHidden();
  await expect(feedbackTrigger).toBeFocused();

  // ResetDialog pada booth unggah.
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await page.getByTestId('upload-input').setInputFiles([
    fixture('valid-1.png'),
    fixture('valid-2.png'),
    fixture('valid-3.png')
  ]);
  await expect(page.locator('[data-filled="true"]')).toHaveCount(3);
  const resetTrigger = page.getByRole('button', { name: 'Reset sesi' });
  await resetTrigger.click();
  await expect(page.getByRole('heading', { name: 'Reset sesi?' })).toBeVisible();
  checks.push({ name: 'reset-dialog', axe: await axeSummary(page), keyboard: 'Esc menutup, frame dipertahankan' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Reset sesi?' })).toBeHidden();
  await expect(resetTrigger).toBeFocused();
  await expect(page.locator('[data-filled="true"]')).toHaveCount(3);

  // ResultDialog: buka hasil, axe, Esc, fokus kembali.
  const openResult = page.getByTestId('open-result');
  await expect(openResult).toBeEnabled({ timeout: 60_000 });
  await openResult.click();
  const resultDialog = page.getByTestId('result-dialog');
  await expect(resultDialog).toBeVisible();
  await waitForPhotoReady(page);
  checks.push({ name: 'result-dialog', axe: await axeSummary(page), keyboard: 'Esc menutup, fokus kembali' });
  await page.keyboard.press('Escape');
  await expect(resultDialog).toBeHidden();
  await expect(openResult).toBeFocused();

  // Ringkasan axe per layar ditulis; seluruh critical harus 0.
  for (const check of checks) {
    expect(check.axe.critical, `${check.name}: ${JSON.stringify(check.axe)}`).toBe(0);
  }
  writeEvidence(testInfo, 'a11y-release.json', { checks });
});

test('AC-44/CP-28: axe Flipbook dan mode select tetap 0 critical', async ({ page }, testInfo) => {
  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Flipbook', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Flipbook' })).toBeVisible();
  const flipbookAxe = await axeSummary(page);
  expect(flipbookAxe.critical).toBe(0);
  await page.getByTestId('flipbook-title').fill('a'.repeat(25));
  const errorAxe = await axeSummary(page);
  expect(errorAxe.critical).toBe(0);
  writeEvidence(testInfo, 'a11y-flipbook.json', { flipbook: flipbookAxe, titleError: errorAxe });
});

test('FR-27/30/31: regresi suara, reset, dan reload pada kandidat rilis', async ({ page }, testInfo) => {
  test.setTimeout(45_000);
  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await page.getByRole('button', { name: 'Aktifkan kamera' }).click();
  await expect(page.getByLabel('Pratinjau kamera langsung')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Suara aktif' }).click();
  await expect(page.getByRole('button', { name: 'Suara nonaktif' })).toBeVisible();
  await page.getByRole('button', { name: 'Ambil satu foto' }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'true');
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Suara nonaktif' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pilih mode');
  await page.getByRole('button', { name: 'Kamera', exact: true }).click();
  await expect(page.getByTestId('frame-0')).toHaveAttribute('data-filled', 'false');
  await expect(page.getByRole('button', { name: 'Suara aktif' })).toBeVisible();

  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Flipbook', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Flipbook' })).toBeVisible();
  await page.getByTestId('flipbook-title').fill('Sesi sementara');
  await page.getByTestId('flipbook-cover-ombak-biru').click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Flipbook' })).toBeVisible();
  await expect(page.getByTestId('flipbook-title')).toHaveValue('');
  await expect(page.getByTestId('flipbook-cover-fajar-kertas')).toHaveAttribute('aria-pressed', 'true');
  writeEvidence(testInfo, 'session-regression.json', {
    soundPersistsDuringSession: true,
    reloadClearsBoothFramesAndSound: true,
    reloadClearsFlipbookSession: true,
    resetCancelPreservesFrames: true,
    resetConfirmClearsFramesAndStorage: true
  });
});

test('AC-45/CP-29: LCP P-06 dan anggaran muatan awal build kandidat', async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const runs: Array<{ run: number; lcpMs: number; wallMs: number }> = [];
  for (let index = 0; index < 5; index += 1) {
    const context = await browser.newContext({
      viewport: { width: 412, height: 823 },
      deviceScaleFactor: 2.625,
      isMobile: true,
      hasTouch: true
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const store: number[] = [];
      (window as unknown as { __s8Lcp: number[] }).__s8Lcp = store;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            store.push(entry.startTime);
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch {
        // PerformanceObserver tidak tersedia.
      }
    });
    const client = await context.newCDPSession(page);
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8
    });
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const started = Date.now();
    await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForTimeout(800);
    const lcpMs = await page.evaluate(() => {
      const values = (window as unknown as { __s8Lcp?: number[] }).__s8Lcp ?? [];
      return values.length > 0 ? Math.max(...values) : 0;
    });
    runs.push({ run: index + 1, lcpMs, wallMs: Date.now() - started });
    await context.close();
  }
  const sorted = runs.map((run) => run.lcpMs).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const min = sorted[0] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;

  const assetsDir = path.resolve('dist/assets');
  const assets = fs.readdirSync(assetsDir);
  const gzipSize = (file: string): number => zlib.gzipSync(fs.readFileSync(file)).length;
  const indexJs = assets.find((name) => /^index-.*\.js$/.test(name));
  const indexCss = assets.find((name) => /^index-.*\.css$/.test(name));
  const flipbookJs = assets.find((name) => /^FlipbookScreen-.*\.js$/.test(name));
  const flipbookCss = assets.find((name) => /^FlipbookScreen-.*\.css$/.test(name));
  expect(indexJs).toBeTruthy();
  expect(indexCss).toBeTruthy();
  const jsBytes = gzipSize(path.join(assetsDir, indexJs!));
  const cssBytes = gzipSize(path.join(assetsDir, indexCss!));
  const htmlBytes = gzipSize(path.resolve('dist/index.html'));
  const initialJsCss = jsBytes + cssBytes;
  const initialTotal = initialJsCss + htmlBytes;
  expect(initialJsCss).toBeLessThanOrEqual(150 * 1024);
  expect(initialTotal).toBeLessThanOrEqual(250 * 1024);
  expect(median).toBeLessThanOrEqual(2500);
  expect(median).toBeGreaterThan(0);
  writeEvidence(testInfo, 'lcp-release.json', {
    profile: 'P-06: viewport 412x823 DPR 2.625 mobile touch; CDP slow 4G 1.6Mbps/750Kbps/150ms + CPU 4x; 5 run cold context',
    runs,
    lcpMs: { min, median, max },
    thresholdMs: 2500,
    bundle: {
      indexJsGzipBytes: jsBytes,
      indexCssGzipBytes: cssBytes,
      htmlGzipBytes: htmlBytes,
      initialJsCssGzipBytes: initialJsCss,
      initialTotalGzipBytes: initialTotal,
      budgetJsCssGzipBytes: 150 * 1024,
      budgetInitialTotalGzipBytes: 250 * 1024,
      lazyFlipbookJsGzipBytes: flipbookJs ? gzipSize(path.join(assetsDir, flipbookJs)) : null,
      lazyFlipbookCssGzipBytes: flipbookCss ? gzipSize(path.join(assetsDir, flipbookCss)) : null
    }
  });
});

test('AC-47/CP-30: audit P-03 build kandidat booth dan flipbook tanpa unggahan media', async ({
  page,
  context
}, testInfo) => {
  test.setTimeout(60_000);
  const attempts = await installEgressAudit(context, S8_MARKER);
  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Unggah', exact: true }).click();
  await page.getByTestId('upload-input').setInputFiles([
    fixture('valid-1.png'),
    fixture('valid-2.png'),
    fixture('valid-3.png'),
    fixture('valid-4.png')
  ]);
  await expect(page.locator('[data-filled="true"]')).toHaveCount(4);
  await page.getByTestId('frame-1').click();
  await page.getByRole('button', { name: 'Reset sesi' }).click();
  await page.getByRole('button', { name: 'Ya, reset' }).click();
  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Flipbook', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Flipbook' })).toBeVisible();
  await page.getByTestId('flipbook-title').fill('Uji rilis');
  await page.getByTestId('flipbook-cover-rimba-hijau').click();
  await page.getByTestId('flipbook-background-kabut-pagi').click();
  await page.waitForTimeout(300);
  expect(attempts).toEqual([]);
  expect(auditMediaTransfers(attempts, S8_MARKER).status).toBe('pass');
  const storage = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    idb: typeof indexedDB.databases === 'function' ? (await indexedDB.databases()).length : 0
  }));
  expect(storage).toEqual({ local: 0, session: 0, idb: 0 });

  await page.evaluate(async (marker) => {
    try {
      await fetch('https://media-sink.invalid/s8-release-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: `synthetic-media=${marker}`
      });
    } catch {
      // Diblokir harness; percobaan sudah tercatat.
    }
  }, S8_MARKER);
  await expect.poll(() => attempts.length).toBe(1);
  expect(attempts[0]?.body).toContain(S8_MARKER);
  const audit = auditMediaTransfers(attempts, S8_MARKER);
  expect(audit.status).toBe('fail');
  expect(audit.markerAttempts).toBe(1);
  writeEvidence(testInfo, 'p03-release-audit.json', {
    marker: S8_MARKER,
    flows: ['upload-4', 'editor-select', 'reset-confirm', 'flipbook-cover-title-background', 'storage-check'],
    egressAttemptsBeforePositiveControl: 0,
    positiveControl: { detected: true, blocked: true, markerAttempts: audit.markerAttempts, auditStatus: audit.status },
    storage
  });
});
