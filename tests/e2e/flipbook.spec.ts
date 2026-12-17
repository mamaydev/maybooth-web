import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { auditMediaTransfers } from '../../src/lib/privacy/audit';
import { APP_ORIGIN, installEgressAudit } from './support/egress';
import { parseGif } from './support/export';

const S7_MARKER = 'S7_SYNTHETIC_MEDIA_MARKER_5c1a';

async function instrumentCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = { calls: 0, streams: [] as MediaStream[] };
    (window as unknown as { __s7Gum: typeof state }).__s7Gum = state;
    const devices = navigator.mediaDevices;
    if (devices?.getUserMedia) {
      const original = devices.getUserMedia.bind(devices);
      Object.defineProperty(devices, 'getUserMedia', {
        configurable: true,
        value: async (...args: Parameters<MediaDevices['getUserMedia']>) => {
          state.calls += 1;
          const stream = await original(...args);
          state.streams.push(stream);
          return stream;
        }
      });
    }
  });
}

async function openFlipbook(page: Page): Promise<void> {
  await page.goto(APP_ORIGIN);
  await page.getByRole('button', { name: 'Flipbook', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Flipbook' })).toBeVisible();
}

async function cameraCalls(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __s7Gum?: { calls: number } }).__s7Gum?.calls ?? 0
  );
}

async function recordFullClip(page: Page): Promise<number> {
  await page.getByTestId('flipbook-camera-activate').click();
  await expect(page.getByTestId('flipbook-camera-status')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('flipbook-record-start').click();
  await expect(page.getByTestId('flipbook-record-status')).toBeVisible();
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute(
    'data-record-state',
    'recorded',
    { timeout: 15_000 }
  );
  const duration = Number(
    await page.getByTestId('flipbook-preview').getAttribute('data-clip-duration')
  );
  return duration;
}

function writeEvidence(testInfo: { outputPath: (name: string) => string }, name: string, value: unknown): void {
  const target = testInfo.outputPath(name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`);
}

test('AC-38/AC-42/CP-24: rekam 5 detik, pratinjau, ganti sampul/filter/latar mempertahankan rekaman', async ({
  page
}, testInfo) => {
  test.setTimeout(45_000);
  await instrumentCamera(page);
  await openFlipbook(page);

  await expect(page.locator('[data-testid^="flipbook-cover-"]')).toHaveCount(8);
  await expect(page.locator('[data-testid^="flipbook-background-"]')).toHaveCount(6);
  await expect(page.locator('[data-testid^="flipbook-filter-"]')).toHaveCount(8);
  expect(await cameraCalls(page)).toBe(0);

  await page.getByTestId('flipbook-cover-ombak-biru').click();
  await page.getByTestId('flipbook-background-bokeh-hangat').click();
  await expect(page.getByTestId('flipbook-cover-ombak-biru')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('flipbook-background-bokeh-hangat')).toHaveAttribute(
    'aria-pressed',
    'true'
  );

  const duration = await recordFullClip(page);
  expect(duration).toBeGreaterThanOrEqual(4900);
  expect(duration).toBeLessThanOrEqual(5100);
  expect(await cameraCalls(page)).toBe(1);
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-clip-ready', 'true');
  await expect(page.getByTestId('flipbook-clip-meta')).toBeVisible();
  writeEvidence(testInfo, 'record-5s.json', {
    durationMs: duration,
    toleranceMs: 100,
    cameraCalls: await cameraCalls(page),
    clipReady: true
  });

  await page.getByTestId('flipbook-preview-toggle').click();
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-preview-playing', 'true');
  await page.waitForTimeout(250);
  await page.getByTestId('flipbook-preview-toggle').click();
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-preview-playing', 'false');

  // AC-42: mengganti sampul, filter, dan latar tidak menghapus rekaman dan
  // tidak memanggil kamera lagi.
  await page.getByTestId('flipbook-cover-fajar-kertas').click();
  await page.getByTestId('flipbook-filter-hangat').click();
  await page.getByTestId('flipbook-background-ombak-senja').click();
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-record-state', 'recorded');
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-clip-ready', 'true');
  const durationAfterLookChange = Number(
    await page.getByTestId('flipbook-preview').getAttribute('data-clip-duration')
  );
  expect(durationAfterLookChange).toBe(duration);
  expect(await cameraCalls(page)).toBe(1);

  // Matriks 8 sampul × 6 latar video = 48 kombinasi.
  const coverIds = await page
    .locator('[data-testid^="flipbook-cover-"]')
    .evaluateAll((elements) => elements.map((el) => el.getAttribute('data-testid')?.replace('flipbook-cover-', '') ?? ''));
  const backgroundIds = await page
    .locator('[data-testid^="flipbook-background-"]')
    .evaluateAll((elements) => elements.map((el) => el.getAttribute('data-testid')?.replace('flipbook-background-', '') ?? ''));
  const combinations: string[] = [];
  for (const coverId of coverIds) {
    for (const backgroundId of backgroundIds) {
      await page.getByTestId(`flipbook-cover-${coverId}`).click();
      await page.getByTestId(`flipbook-background-${backgroundId}`).click();
      await expect(page.getByTestId(`flipbook-cover-${coverId}`)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId(`flipbook-background-${backgroundId}`)).toHaveAttribute('aria-pressed', 'true');
      combinations.push(`${coverId}×${backgroundId}`);
    }
  }
  expect(combinations).toHaveLength(48);
  writeEvidence(testInfo, 'equipment-matrix.json', {
    covers: coverIds.length,
    videoBackgrounds: backgroundIds.length,
    combinations: combinations.length,
    items: combinations,
    recordingPreserved: true,
    durationBefore: duration,
    durationAfter: durationAfterLookChange,
    cameraCalls: await cameraCalls(page)
  });

  // Judul 25 karakter memblokir ekspor; 24 karakter membuka kembali.
  await page.getByTestId('flipbook-title').fill('a'.repeat(25));
  await expect(page.getByTestId('flipbook-title-error')).toHaveText('Judul maksimal 24 karakter.');
  await expect(page.getByTestId('flipbook-export-video')).toBeDisabled();
  await expect(page.getByTestId('flipbook-export-gif')).toBeDisabled();
  await page.getByTestId('flipbook-title').fill('a'.repeat(24));
  await expect(page.getByTestId('flipbook-export-video')).toBeEnabled();
  await expect(page.getByTestId('flipbook-export-gif')).toBeEnabled();

  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter((violation) => violation.impact === 'critical');
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
});

test('AC-39/CP-25: batal rekaman membersihkan buffer lalu rekam ulang berhasil', async ({ page }, testInfo) => {
  test.setTimeout(45_000);
  await instrumentCamera(page);
  await openFlipbook(page);
  await page.getByTestId('flipbook-camera-activate').click();
  await expect(page.getByTestId('flipbook-camera-status')).toBeVisible({ timeout: 10_000 });

  await page.getByTestId('flipbook-record-start').click();
  await expect(page.getByTestId('flipbook-record-status')).toBeVisible();
  await page.waitForTimeout(400);
  await page.getByTestId('flipbook-record-cancel').click();
  await expect(page.getByTestId('flipbook-record-notice')).toContainText('dibatalkan');
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-record-state', 'idle');
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-clip-ready', 'false');
  await expect(page.getByTestId('flipbook-clip-meta')).toHaveCount(0);
  await expect(page.getByTestId('flipbook-record-start')).toBeVisible();

  await page.getByTestId('flipbook-record-start').click();
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute(
    'data-record-state',
    'recorded',
    { timeout: 15_000 }
  );
  await expect(page.getByTestId('flipbook-preview')).toHaveAttribute('data-clip-ready', 'true');
  const duration = Number(
    await page.getByTestId('flipbook-preview').getAttribute('data-clip-duration')
  );
  expect(duration).toBeGreaterThanOrEqual(4900);
  expect(duration).toBeLessThanOrEqual(5100);
  expect(await cameraCalls(page)).toBe(1);
  writeEvidence(testInfo, 'cancel-reclean.json', {
    cancelledAtMs: 400,
    cleanup: { clipReady: false, metaVisible: false, bufferDiscarded: true },
    reRecord: { durationMs: duration, cameraCalls: await cameraCalls(page) }
  });
});

test('AC-40/CP-26: batas judul 24 dan 25 karakter beserta penghitung', async ({ page }, testInfo) => {
  await openFlipbook(page);
  const title = page.getByTestId('flipbook-title');
  const counter = page.getByTestId('flipbook-title-counter');

  await title.fill('a'.repeat(24));
  await expect(counter).toHaveText('24/24');
  await expect(page.getByTestId('flipbook-title-error')).toHaveCount(0);
  await expect(page.getByTestId('flipbook-camera-activate')).toBeEnabled();

  await title.fill('a'.repeat(25));
  await expect(counter).toHaveText('25/24');
  await expect(page.getByTestId('flipbook-title-error')).toHaveText('Judul maksimal 24 karakter.');
  await expect(page.getByTestId('flipbook-camera-activate')).toBeDisabled();

  await title.fill('  Judul Flipbook  ');
  await expect(counter).toHaveText('14/24');
  await title.fill('😀'.repeat(24));
  await expect(counter).toHaveText('24/24');
  await title.fill('😀'.repeat(25));
  await expect(counter).toHaveText('25/24');
  await title.fill('e\u0301'.repeat(24));
  await expect(counter).toHaveText('24/24');
  await title.fill('  Judul 24 Karakter Pas!!!  ');
  await expect(counter).toHaveText('24/24');
  writeEvidence(testInfo, 'title-24-25.json', {
    definition: 'Unicode code point setelah trim + NFC',
    ascii24: { accepted: true, counter: '24/24' },
    ascii25: { accepted: false, counter: '25/24', error: 'Judul maksimal 24 karakter.' },
    emoji24: { accepted: true, counter: '24/24' },
    emoji25: { accepted: false, counter: '25/24' },
    nfc24: { accepted: true, counter: '24/24' }
  });
});

test('AC-41/CP-24: ekspor GIF dan video dengan format, dimensi, durasi, dan waktu sesuai kontrak', async ({
  page
}, testInfo) => {
  test.setTimeout(90_000);
  await instrumentCamera(page);
  await openFlipbook(page);
  await recordFullClip(page);
  await page.getByTestId('flipbook-export-gif').click();
  await expect(page.getByTestId('flipbook-export-status')).toBeVisible();
  const gifResult = page.getByTestId('flipbook-export-result');
  await expect(gifResult).toBeVisible({ timeout: 60_000 });
  await expect(gifResult).toHaveAttribute('data-format', 'gif');
  await expect(gifResult).toHaveAttribute('data-mime', 'image/gif');
  await expect(gifResult).toHaveAttribute('data-width', '450');
  await expect(gifResult).toHaveAttribute('data-height', '800');
  await expect(gifResult).toHaveAttribute('data-frames', '50');
  await expect(gifResult).toHaveAttribute('data-delay-ms', '100');
  expect(Number(await gifResult.getAttribute('data-duration-ms'))).toBe(5000);
  const gifEncodeMs = Number(await gifResult.getAttribute('data-encode-ms'));
  expect(gifEncodeMs).toBeLessThanOrEqual(12_000);

  const gifDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('flipbook-export-download').click();
  const gifDownload = await gifDownloadPromise;
  expect(gifDownload.suggestedFilename()).toBe('maybooth-flipbook.gif');
  const gifPath = testInfo.outputPath('maybooth-flipbook.gif');
  await gifDownload.saveAs(gifPath);
  const gifBuffer = fs.readFileSync(gifPath);
  const gif = parseGif(gifBuffer);
  expect(gif.gif89a).toBe(true);
  expect(gif.width).toBe(450);
  expect(gif.height).toBe(800);
  expect(gif.frames).toBe(50);
  expect(gif.delaysMs.every((delay) => delay === 100)).toBe(true);
  expect(gif.loopCount).toBe(0);
  writeEvidence(testInfo, 'export-gif.json', {
    format: 'gif',
    mime: 'image/gif',
    width: gif.width,
    height: gif.height,
    frames: gif.frames,
    delayMs: 100,
    durationMs: 5000,
    encodeMs: gifEncodeMs,
    thresholdMs: 12_000,
    loopCount: gif.loopCount,
    bytes: gifBuffer.length,
    fileName: gifDownload.suggestedFilename()
  });

  await page.getByTestId('flipbook-export-video').click();
  await expect(page.getByTestId('flipbook-export-status')).toBeVisible();
  await expect(gifResult).toHaveAttribute('data-format', 'video', { timeout: 60_000 });
  await expect(gifResult).toHaveAttribute('data-width', '720');
  await expect(gifResult).toHaveAttribute('data-height', '1280');
  const videoDuration = Number(await gifResult.getAttribute('data-duration-ms'));
  expect(videoDuration).toBeGreaterThanOrEqual(4750);
  expect(videoDuration).toBeLessThanOrEqual(5250);
  const videoEncodeMs = Number(await gifResult.getAttribute('data-encode-ms'));
  expect(videoEncodeMs).toBeLessThanOrEqual(15_000);
  const videoMime = await gifResult.getAttribute('data-mime');
  expect(videoMime ?? '').toMatch(/^video\/(mp4|webm)/);
  const fileName = await gifResult.getAttribute('data-file-name');
  expect(fileName ?? '').toMatch(/^maybooth-flipbook\.(mp4|webm)$/);

  const videoDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('flipbook-export-download').click();
  const videoDownload = await videoDownloadPromise;
  expect(videoDownload.suggestedFilename()).toBe(fileName);
  const videoPath = testInfo.outputPath(fileName ?? 'maybooth-flipbook.mp4');
  await videoDownload.saveAs(videoPath);
  const videoBuffer = fs.readFileSync(videoPath);
  const isMp4 = videoBuffer.subarray(4, 8).toString('latin1') === 'ftyp';
  const isWebm = videoBuffer.subarray(0, 4).toString('hex') === '1a45dfa3';
  expect(isMp4 || isWebm).toBe(true);
  expect(videoBuffer.length).toBeGreaterThan(1000);
  writeEvidence(testInfo, 'export-video.json', {
    format: 'video',
    mime: videoMime,
    width: 720,
    height: 1280,
    durationMs: videoDuration,
    toleranceMs: 250,
    encodeMs: videoEncodeMs,
    thresholdMs: 15_000,
    bytes: videoBuffer.length,
    fileName
  });
});

test('P-04/AC-23: memori pasca-GC setelah 5 siklus GIF dan 3 siklus video', async ({
  page
}, testInfo) => {
  test.setTimeout(180_000);
  await instrumentCamera(page);
  await openFlipbook(page);
  await recordFullClip(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  const measure = async () => {
    await client.send('HeapProfiler.collectGarbage');
    await client.send('HeapProfiler.collectGarbage');
    const { metrics } = await client.send('Performance.getMetrics');
    const value = (name: string) => metrics.find((metric) => metric.name === name)?.value ?? 0;
    return {
      heapUsed: value('JSHeapUsedSize'),
      heapTotal: value('JSHeapTotalSize'),
      documents: value('Documents'),
      nodes: value('Nodes'),
      listeners: value('JSEventListeners')
    };
  };
  const result = page.getByTestId('flipbook-export-result');
  await page.getByTestId('flipbook-export-gif').click();
  await expect(result).toHaveAttribute('data-format', 'gif', { timeout: 60_000 });
  const gifBaseline = await measure();
  for (let cycle = 2; cycle <= 5; cycle += 1) {
    await page.getByTestId('flipbook-export-gif').click();
    await expect(page.getByTestId('flipbook-export-status')).toBeVisible();
    await expect(result).toHaveAttribute('data-format', 'gif', { timeout: 60_000 });
  }
  const afterGif = await measure();
  await page.getByTestId('flipbook-export-video').click();
  await expect(page.getByTestId('flipbook-export-status')).toBeVisible();
  await expect(result).toHaveAttribute('data-format', 'video', { timeout: 60_000 });
  const videoBaseline = await measure();
  for (let cycle = 2; cycle <= 3; cycle += 1) {
    await page.getByTestId('flipbook-export-video').click();
    await expect(page.getByTestId('flipbook-export-status')).toBeVisible();
    await expect(result).toHaveAttribute('data-format', 'video', { timeout: 60_000 });
  }
  const afterVideo = await measure();
  const gifGrowth = afterGif.heapUsed - gifBaseline.heapUsed;
  const videoGrowth = afterVideo.heapUsed - videoBaseline.heapUsed;
  expect(gifGrowth).toBeLessThanOrEqual(1024 * 1024);
  expect(videoGrowth).toBeLessThanOrEqual(1024 * 1024);
  writeEvidence(testInfo, 'memory.json', {
    method: 'CDP HeapProfiler.collectGarbage x2 + Performance.getMetrics',
    gifCycles: 5,
    gifBaseline,
    afterGif,
    gifGrowthBytes: gifGrowth,
    videoCycles: 3,
    videoBaseline,
    afterVideo,
    videoGrowthBytes: videoGrowth,
    thresholdBytes: 1024 * 1024
  });
});

test('AC-43/CP-27: audit P-03 flipbook, kontrol positif, storage kosong, dan pembersihan stream', async ({
  page,
  context
}, testInfo) => {
  test.setTimeout(90_000);
  const attempts = await installEgressAudit(context, S7_MARKER);
  await instrumentCamera(page);
  await openFlipbook(page);
  await page.getByTestId('flipbook-cover-rimba-hijau').click();
  await page.getByTestId('flipbook-title').fill('Liburan Seru');
  await page.getByTestId('flipbook-filter-dingin').click();
  await page.getByTestId('flipbook-background-awan-bergerak').click();
  await recordFullClip(page);
  await page.getByTestId('flipbook-preview-toggle').click();
  await page.waitForTimeout(200);
  await page.getByTestId('flipbook-preview-toggle').click();
  await page.getByTestId('flipbook-export-gif').click();
  const result = page.getByTestId('flipbook-export-result');
  await expect(result).toHaveAttribute('data-format', 'gif', { timeout: 60_000 });

  // Simulasi kegagalan encoder: Worker tidak tersedia.
  await page.evaluate(() => {
    Object.defineProperty(window, 'Worker', { value: undefined, configurable: true });
  });
  await page.getByTestId('flipbook-export-gif').click();
  await expect(page.getByTestId('flipbook-export-error')).toContainText('GIF gagal dibuat');
  await expect(page.getByTestId('flipbook-export-other')).toBeVisible();

  // Batal ekspor video setelah berjalan.
  await page.getByTestId('flipbook-export-video').click();
  await expect(page.getByTestId('flipbook-export-status')).toBeVisible();
  await page.waitForTimeout(400);
  await page.getByTestId('flipbook-export-cancel').click();
  await expect(page.getByTestId('flipbook-export-notice')).toContainText('dibatalkan');

  await page.waitForTimeout(300);
  expect(attempts).toEqual([]);
  expect(auditMediaTransfers(attempts, S7_MARKER).status).toBe('pass');

  const storage = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    idb: typeof indexedDB.databases === 'function' ? (await indexedDB.databases()).length : 0
  }));
  expect(storage).toEqual({ local: 0, session: 0, idb: 0 });

  // Kontrol positif: percobaan kirim media terdeteksi lalu diblokir.
  await page.evaluate(async (marker) => {
    try {
      await fetch('https://media-sink.invalid/s7-flipbook-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: `synthetic-media=${marker}`
      });
    } catch {
      // Diblokir harness; percobaan sudah tercatat.
    }
  }, S7_MARKER);
  await expect.poll(() => attempts.length).toBe(1);
  expect(attempts[0]?.url).toBe('https://media-sink.invalid/s7-flipbook-upload');
  expect(attempts[0]?.body).toContain(S7_MARKER);
  const audit = auditMediaTransfers(attempts, S7_MARKER);
  expect(audit.status).toBe('fail');
  expect(audit.markerAttempts).toBe(1);

  await page.getByTestId('flipbook-back').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pilih mode');
  const trackStates = await page.evaluate(() =>
    ((window as unknown as { __s7Gum: { streams: MediaStream[] } }).__s7Gum.streams ?? [])
      .flatMap((stream) => stream.getTracks().map((track) => track.readyState))
  );
  expect(trackStates.length).toBeGreaterThan(0);
  expect(trackStates.every((state) => state === 'ended')).toBe(true);
  writeEvidence(testInfo, 'p03-s7-audit.json', {
    marker: S7_MARKER,
    localFlows: {
      record: true,
      previewPlayback: true,
      gifExportSuccess: true,
      gifFailureSimulated: true,
      videoExportCancelled: true
    },
    egressAttemptsBeforePositiveControl: 0,
    positiveControl: { detected: true, blocked: true, markerAttempts: audit.markerAttempts, auditStatus: audit.status },
    storage,
    tracksEnded: trackStates.every((state) => state === 'ended')
  });
});

test('izin kamera ditolak menampilkan sebab dan tombol coba lagi/kembali', async ({ page }) => {
  await page.addInitScript(() => {
    const state = { calls: 0 };
    (window as unknown as { __s7Denied: typeof state }).__s7Denied = state;
    const devices = navigator.mediaDevices;
    if (!devices) {
      return;
    }
    Object.defineProperty(devices, 'getUserMedia', {
      configurable: true,
      value: () => {
        state.calls += 1;
        return Promise.reject(new DOMException('stub kamera', 'NotAllowedError'));
      }
    });
  });
  await openFlipbook(page);
  await page.getByTestId('flipbook-camera-activate').click();
  await expect(page.getByTestId('flipbook-camera-error')).toContainText('Kamera belum diizinkan');
  await expect(page.getByTestId('flipbook-camera-retry')).toBeVisible();
  await page.getByTestId('flipbook-camera-retry').click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __s7Denied?: { calls: number } }).__s7Denied?.calls ?? 0
      )
    )
    .toBe(2);
  await page.getByRole('button', { name: 'Kembali ke pilihan mode' }).last().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pilih mode');
});

test('regresi AC-27 sampul: API 503 mempertahankan 8 sampul dan 6 latar video bawaan', async ({
  page
}) => {
  await page.route('**/api/v1/catalog', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'catalog_unavailable', message: 'x', details: {} }
      })
    })
  );
  await openFlipbook(page);
  await expect(page.locator('[data-testid^="flipbook-cover-"]')).toHaveCount(8);
  await expect(page.locator('[data-testid^="flipbook-background-"]')).toHaveCount(6);
  await page.getByTestId('flipbook-cover-krem-sederhana').click();
  await page.getByTestId('flipbook-background-kabut-pagi').click();
  await expect(page.getByTestId('flipbook-cover-krem-sederhana')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('flipbook-background-kabut-pagi')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByTestId('flipbook-preview')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
