import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

import { copy } from '../../src/lib/copy/id';
import {
  clickAndCaptureDownload,
  closeResultDialog,
  comparePngToPreview,
  decodeGifInPage,
  decodeVideoInPage,
  installExportInstrumentation,
  installProgressObserver,
  openResultDialog,
  parseGif,
  parsePng,
  readInstrumentation,
  readProgressObserver,
  readVideoElement,
  selectResultTab,
  waitForPhotoReady,
  waitForTabReady
} from './support/export';
import {
  openUploadBooth,
  selectDesign,
  uploadPhotos,
  waitForStrip
} from './support/strip';

const FOUR_PHOTOS = ['valid-1.png', 'valid-2.png', 'valid-3.png', 'valid-4.png'];
const THREE_PHOTOS = FOUR_PHOTOS.slice(0, 3);

async function uploadCount(page: Page, count: number): Promise<void> {
  await openUploadBooth(page);
  await uploadPhotos(page, count === 4 ? FOUR_PHOTOS : THREE_PHOTOS);
  await waitForStrip(page);
}

for (const count of [4, 3] as const) {
  test(`AC-20 PNG ${count} foto: unduh 900x2700 lossless dan identik dengan pratinjau`, async ({
    page
  }, testInfo) => {
    test.setTimeout(60_000);
    await uploadCount(page, count);
    await selectDesign(page, count === 4 ? 'klasik-kertas' : 'film-perak');

    await openResultDialog(page);
    const ready = await waitForPhotoReady(page);
    const encodeMs = Number(await ready.getAttribute('data-encode-ms'));
    const bytes = Number(await ready.getAttribute('data-bytes'));
    const mime = await ready.getAttribute('data-mime');
    expect(encodeMs).toBeGreaterThan(0);
    expect(bytes).toBeGreaterThan(1000);
    expect(mime).toBe('image/png');

    const previewImage = page.getByTestId('result-photo-preview');
    await expect(previewImage).toHaveAttribute(
      'alt',
      copy.resultPhotoAlt(
        count === 4 ? 'Klasik Kertas' : 'Film Perak',
        count
      )
    );
    await expect
      .poll(() =>
        previewImage.evaluate((element) => {
          const image = element as HTMLImageElement;
          return `${image.naturalWidth}x${image.naturalHeight}`;
        })
      )
      .toBe('900x2700');

    await page
      .getByTestId('result-dialog')
      .screenshot({ path: testInfo.outputPath(`ac-20-dialog-photo-${count}.png`) });

    const target = testInfo.outputPath(`maybooth-strip-${count}.png`);
    const { buffer, suggestedFilename, failure } = await clickAndCaptureDownload(
      page,
      'download-photo',
      target
    );
    expect(failure).toBeNull();
    expect(suggestedFilename).toBe(`maybooth-strip-${count}.png`);

    const header = parsePng(buffer);
    expect(header).toMatchObject({
      signature: true,
      width: 900,
      height: 2700,
      bitDepth: 8,
      colorType: 6
    });

    const parity = await comparePngToPreview(page, buffer);
    expect(parity).toMatchObject({
      width: 900,
      height: 2700,
      differing: 0,
      maxChannelDelta: 0
    });

    fs.writeFileSync(
      testInfo.outputPath(`ac-20-png-${count}.json`),
      `${JSON.stringify(
        { count, encodeMs, bytes, mime, header, parity, suggestedFilename },
        null,
        2
      )}\n`
    );
  });

  test(`AC-21 GIF ${count} frame: metadata frame, durasi, loop, dimensi, dan unduhan`, async ({
    page
  }, testInfo) => {
    test.setTimeout(60_000);
    await uploadCount(page, count);
    await selectDesign(page, count === 4 ? 'klasik-kertas' : 'film-perak');

    await openResultDialog(page);
    await waitForPhotoReady(page);
    await selectResultTab(page, 'gif');
    const ready = await waitForTabReady(page, 'gif');
    const encodeMs = Number(await ready.getAttribute('data-encode-ms'));
    const bytes = Number(await ready.getAttribute('data-bytes'));
    expect(encodeMs).toBeGreaterThan(0);
    expect(encodeMs).toBeLessThanOrEqual(8000);
    expect(bytes).toBeGreaterThan(1000);

    const preview = page.getByTestId('result-gif-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toHaveAttribute('data-gif-state', 'playing');
    await expect
      .poll(() =>
        preview.evaluate((element) => {
          const image = element as HTMLImageElement;
          return `${image.naturalWidth}x${image.naturalHeight}`;
        })
      )
      .toBe('450x1350');
    await expect(page.getByTestId('gif-toggle')).toBeVisible();

    await page
      .getByTestId('result-dialog')
      .screenshot({ path: testInfo.outputPath(`ac-21-dialog-gif-${count}.png`) });

    const target = testInfo.outputPath(`maybooth-strip-${count}.gif`);
    const { buffer, suggestedFilename, failure } = await clickAndCaptureDownload(
      page,
      'download-gif',
      target
    );
    expect(failure).toBeNull();
    expect(suggestedFilename).toBe(`maybooth-strip-${count}.gif`);

    const gif = parseGif(buffer);
    expect(gif.gif89a).toBe(true);
    expect(gif.width).toBe(450);
    expect(gif.height).toBe(1350);
    expect(gif.frames).toBe(count);
    expect(gif.frameWidths).toEqual(Array(count).fill(450));
    expect(gif.frameHeights).toEqual(Array(count).fill(1350));
    expect(gif.delaysMs).toEqual(Array(count).fill(1250));
    expect(gif.loopCount).toBe(0);

    const decoded = await decodeGifInPage(page, buffer);
    expect(decoded.frameCount).toBe(count);
    expect(Math.round(decoded.durationMs)).toBe(count * 1250);
    expect(decoded.width).toBe(450);
    expect(decoded.height).toBe(1350);

    fs.writeFileSync(
      testInfo.outputPath(`ac-21-gif-${count}.json`),
      `${JSON.stringify(
        { count, encodeMs, bytes, gif, decoded, suggestedFilename },
        null,
        2
      )}\n`
    );
  });

  test(`AC-21 benchmark GIF ${count} frame (P-04: 2 warm-up + 5 run, median <= 8 dtk)`, async ({
    page
  }, testInfo) => {
    test.setTimeout(120_000);
    await uploadCount(page, count);

    const runs: Array<{
      encodeMs: number;
      bytes: number;
      previewMs: number;
    }> = [];
    for (let index = 0; index < 7; index += 1) {
      await openResultDialog(page);
      await selectResultTab(page, 'gif');
      const ready = await waitForTabReady(page, 'gif', 20_000);
      const encodeMs = Number(await ready.getAttribute('data-encode-ms'));
      const bytes = Number(await ready.getAttribute('data-bytes'));
      const previewMs = await page
        .getByTestId('result-gif-preview')
        .evaluate(async (element) => {
          const started = performance.now();
          const image = element as HTMLImageElement;
          if (!image.complete) {
            await new Promise<void>((resolve) => {
              image.onload = () => resolve();
              image.onerror = () => resolve();
            });
          }
          await image.decode().catch(() => undefined);
          return performance.now() - started;
        });
      expect(encodeMs).toBeGreaterThan(0);
      expect(bytes).toBeGreaterThan(1000);
      runs.push({ encodeMs, bytes, previewMs });
      await closeResultDialog(page);
    }

    const warmup = runs.slice(0, 2).map((run) => run.encodeMs);
    const samples = runs.slice(2).map((run) => run.encodeMs);
    const sorted = [...samples].sort((left, right) => left - right);
    const median = sorted[2] ?? 0;
    const min = sorted[0] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;

    const report = {
      profile: 'P-04',
      frames: count,
      warmup,
      samples,
      min,
      median,
      max,
      thresholdMedianMs: 8000,
      raw: runs
    };
    fs.writeFileSync(
      testInfo.outputPath(`ac-21-gif-benchmark-${count}.json`),
      `${JSON.stringify(report, null, 2)}\n`
    );

    expect(samples).toHaveLength(5);
    expect(median).toBeLessThanOrEqual(8000);
  });
}

test('AC-20 benchmark PNG (P-04: 5 warm-up + 10 sampel, median/p95/min/maks)', async ({
  page
}, testInfo) => {
  test.setTimeout(120_000);
  await uploadCount(page, 4);
  await selectDesign(page, 'klasik-kertas');

  const runs: Array<{ encodeMs: number; bytes: number; mime: string }> = [];
  for (let index = 0; index < 15; index += 1) {
    await openResultDialog(page);
    const ready = await waitForPhotoReady(page);
    const encodeMs = Number(await ready.getAttribute('data-encode-ms'));
    const bytes = Number(await ready.getAttribute('data-bytes'));
    const mime = (await ready.getAttribute('data-mime')) ?? '';
    expect(encodeMs).toBeGreaterThan(0);
    expect(bytes).toBeGreaterThan(1000);
    expect(mime).toBe('image/png');
    runs.push({ encodeMs, bytes, mime });
    await closeResultDialog(page);
  }

  const warmup = runs.slice(0, 5).map((run) => run.encodeMs);
  const samples = runs.slice(5).map((run) => run.encodeMs);
  const sorted = [...samples].sort((left, right) => left - right);
  const median =
    sorted.length % 2 === 0
      ? ((sorted[sorted.length / 2 - 1] ?? 0) + (sorted[sorted.length / 2] ?? 0)) / 2
      : (sorted[Math.floor(sorted.length / 2)] ?? 0);
  const p95 =
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  const min = sorted[0] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;

  const report = {
    profile: 'P-04',
    note: 'encodeMs mengukur renderStrip 900x2700 + canvas.toBlob sampai Blob siap',
    warmup,
    samples,
    min,
    median,
    p95,
    max,
    thresholdMedianMs: null,
    raw: runs
  };
  fs.writeFileSync(
    testInfo.outputPath('ac-20-png-benchmark.json'),
    `${JSON.stringify(report, null, 2)}\n`
  );

  expect(warmup).toHaveLength(5);
  expect(samples).toHaveLength(10);
  expect(median).toBeGreaterThan(0);
  expect(p95).toBeGreaterThanOrEqual(median);
});

test('AC-22 video 4 foto: unduh, MIME, dimensi, durasi 5 dtk +/- 0,25, selesai <= 10 dtk, progres', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await installProgressObserver(page);
  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'video');
  const ready = await waitForTabReady(page, 'video', 20_000);
  const encodeMs = Number(await ready.getAttribute('data-encode-ms'));
  const bytes = Number(await ready.getAttribute('data-bytes'));
  const mime = (await ready.getAttribute('data-mime')) ?? '';
  expect(encodeMs).toBeGreaterThan(0);
  expect(encodeMs).toBeLessThanOrEqual(10_000);
  expect(bytes).toBeGreaterThan(1000);
  expect(['video/mp4', 'video/webm']).toContain(mime);

  const progress = await readProgressObserver(page);
  expect(progress.video.length).toBeGreaterThan(1);
  expect(progress.video[0]).toBe(0);
  expect(progress.video.some((value) => value > 0 && value < 100)).toBe(true);

  const preview = page.getByTestId('result-video-preview');
  await expect(preview).toBeVisible();
  const meta = await readVideoElement(preview);
  expect(meta.width).toBe(450);
  expect(meta.height).toBe(1350);
  expect(meta.duration).toBeGreaterThanOrEqual(4.75);
  expect(meta.duration).toBeLessThanOrEqual(5.25);
  expect(meta.controls).toBe(true);
  expect(meta.muted).toBe(true);
  expect(meta.playsInline).toBe(true);
  expect(meta.autoplay).toBe(false);
  expect(meta.paused).toBe(true);
  expect(
    await preview.evaluate((element) => ({
      autoplayAttribute: (element as HTMLVideoElement).hasAttribute('autoplay'),
      controlsAttribute: (element as HTMLVideoElement).hasAttribute('controls'),
      playsInlineAttribute: (element as HTMLVideoElement).hasAttribute(
        'playsinline'
      ),
      posterAttribute: (element as HTMLVideoElement).hasAttribute('poster'),
      preload: (element as HTMLVideoElement).getAttribute('preload')
    }))
  ).toEqual({
    autoplayAttribute: false,
    controlsAttribute: true,
    playsInlineAttribute: true,
    posterAttribute: true,
    preload: 'metadata'
  });

  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-22-dialog-video.png') });

  const extension = mime.includes('mp4') ? 'mp4' : 'webm';
  const target = testInfo.outputPath(`maybooth-strip-4.${extension}`);
  const { buffer, suggestedFilename, failure } = await clickAndCaptureDownload(
    page,
    'download-video',
    target
  );
  expect(failure).toBeNull();
  expect(suggestedFilename).toBe(`maybooth-strip-4.${extension}`);
  if (extension === 'mp4') {
    expect(buffer.subarray(4, 8).toString('latin1')).toBe('ftyp');
  } else {
    expect(buffer.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  }

  const decoded = await decodeVideoInPage(page, buffer, mime);
  expect(decoded.width).toBe(450);
  expect(decoded.height).toBe(1350);
  expect(decoded.duration).toBeGreaterThanOrEqual(4.75);
  expect(decoded.duration).toBeLessThanOrEqual(5.25);

  fs.writeFileSync(
    testInfo.outputPath('ac-22-video.json'),
    `${JSON.stringify(
      {
        mime,
        encodeMs,
        bytes,
        extension,
        headerHex: buffer.subarray(0, 16).toString('hex'),
        preview: meta,
        decoded,
        progress: progress.video,
        suggestedFilename
      },
      null,
      2
    )}\n`
  );
});

test('AC-22 benchmark video (P-04: 1 warm-up + 3 run, durasi dan waktu)', async ({
  page
}, testInfo) => {
  test.setTimeout(120_000);
  await uploadCount(page, 4);

  const runs: Array<{
    encodeMs: number;
    bytes: number;
    mime: string;
    width: number;
    height: number;
    duration: number;
    paused: boolean;
  }> = [];

  for (let index = 0; index < 4; index += 1) {
    await openResultDialog(page);
    await waitForPhotoReady(page);
    await selectResultTab(page, 'video');
    const ready = await waitForTabReady(page, 'video', 20_000);
    const encodeMs = Number(await ready.getAttribute('data-encode-ms'));
    const bytes = Number(await ready.getAttribute('data-bytes'));
    const mime = (await ready.getAttribute('data-mime')) ?? '';
    const meta = await readVideoElement(page.getByTestId('result-video-preview'));
    runs.push({
      encodeMs,
      bytes,
      mime,
      width: meta.width,
      height: meta.height,
      duration: meta.duration,
      paused: meta.paused
    });
    await closeResultDialog(page);
  }

  const warmup = runs[0];
  const samples = runs.slice(1);
  const report = {
    profile: 'P-04',
    warmup,
    samples,
    thresholdEncodeMs: 10_000,
    toleranceMs: 250
  };
  fs.writeFileSync(
    testInfo.outputPath('ac-22-video-benchmark.json'),
    `${JSON.stringify(report, null, 2)}\n`
  );

  expect(samples).toHaveLength(3);
  for (const run of runs) {
    expect(run.encodeMs).toBeGreaterThan(0);
    expect(run.encodeMs).toBeLessThanOrEqual(10_000);
    expect(run.bytes).toBeGreaterThan(1000);
    expect(run.width).toBe(450);
    expect(run.height).toBe(1350);
    expect(run.duration).toBeGreaterThanOrEqual(4.75);
    expect(run.duration).toBeLessThanOrEqual(5.25);
    expect(run.paused).toBe(true);
  }
});

test('AC-23 progres dan pembatalan video: stream dihentikan, kontrol kembali <= 500 ms, mulai ulang', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await installExportInstrumentation(page);
  await installProgressObserver(page);

  let downloads = 0;
  page.on('download', () => {
    downloads += 1;
  });

  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'video');
  await expect(page.getByTestId('loading-video')).toBeVisible();
  await page.waitForFunction(
    () => {
      const list =
        (
          window as unknown as {
            __s4Progress?: { video: number[] };
          }
        ).__s4Progress?.video ?? [];
      return list.some((value) => value > 0 && value < 100);
    },
    undefined,
    { timeout: 10_000 }
  );

  await page.evaluate(() => {
    const holder = window as unknown as {
      __s4Timing: { click: number; idle: number };
    };
    holder.__s4Timing = { click: 0, idle: 0 };
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('[data-testid="cancel-video"]')) {
          holder.__s4Timing.click = performance.now();
        }
      },
      true
    );
    const observer = new MutationObserver(() => {
      if (
        holder.__s4Timing.click > 0 &&
        holder.__s4Timing.idle === 0 &&
        document.querySelector('[data-testid="idle-video"]')
      ) {
        holder.__s4Timing.idle = performance.now();
      }
    });
    observer.observe(document.body, { subtree: true, childList: true });
  });

  await page.getByTestId('cancel-video').click();
  await expect(page.getByTestId('idle-video')).toBeVisible();
  await expect(page.getByTestId('result-notice')).toHaveText(
    copy.resultCancelled('video')
  );
  await expect(page.getByTestId('ready-video')).toHaveCount(0);
  await expect(page.getByTestId('idle-video').getByTestId('start-video')).toBeEnabled();

  const timing = await page.evaluate(
    () =>
      (
        window as unknown as {
          __s4Timing: { click: number; idle: number };
        }
      ).__s4Timing
  );
  expect(timing.click).toBeGreaterThan(0);
  expect(timing.idle).toBeGreaterThanOrEqual(timing.click);
  expect(timing.idle - timing.click).toBeLessThanOrEqual(500);
  expect(downloads).toBe(0);

  const afterCancel = await readInstrumentation(page);
  expect(afterCancel.streams).toBeGreaterThan(0);
  expect(afterCancel.endedStreams).toBe(afterCancel.streams);
  expect(afterCancel.liveTracks).toBe(0);

  await page.getByTestId('start-video').click();
  await expect(page.getByTestId('loading-video')).toBeVisible();
  await expect(page.getByTestId('result-notice')).toHaveCount(0);
  await page.waitForFunction(
    () => {
      const list =
        (
          window as unknown as {
            __s4Progress?: { video: number[] };
          }
        ).__s4Progress?.video ?? [];
      return list.length > 0 && list[list.length - 1] > 0;
    },
    undefined,
    { timeout: 5000 }
  );

  await closeResultDialog(page);
  await expect(page.getByTestId('open-result')).toBeFocused();
  expect(downloads).toBe(0);

  const afterClose = await readInstrumentation(page);
  expect(afterClose.streams).toBe(2);
  expect(afterClose.endedStreams).toBe(2);
  expect(afterClose.liveTracks).toBe(0);
  expect(afterClose.activeUrls).toBe(0);

  const progress = await readProgressObserver(page);
  expect(progress.video.some((value) => value > 0 && value < 100)).toBe(true);

  fs.writeFileSync(
    testInfo.outputPath('ac-23-video-cancel.json'),
    `${JSON.stringify(
      {
        cancelMs: timing.idle - timing.click,
        progress: progress.video,
        afterCancel,
        afterClose
      },
      null,
      2
    )}\n`
  );
});

test('AC-23 GIF progres dan pembatalan worker lambat: terminate, kontrol kembali <= 500 ms, mulai ulang', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await installExportInstrumentation(page);
  await installProgressObserver(page);

  await page.evaluate(() => {
    interface FakeRecord {
      worker: SlowWorker;
      terminated: boolean;
    }
    const records: FakeRecord[] = [];
    (
      window as unknown as { __s4FakeWorkers: FakeRecord[] }
    ).__s4FakeWorkers = records;

    class SlowWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: ((event: { message?: string }) => void) | null = null;
      terminated = false;
      timers: Array<ReturnType<typeof setTimeout>> = [];

      constructor(public url: string) {
        records.push({ worker: this, terminated: false });
      }

      postMessage(message: { frames?: unknown[] }): void {
        const total = message.frames?.length ?? 4;
        for (let step = 1; step <= total; step += 1) {
          this.timers.push(
            setTimeout(() => {
              if (!this.terminated) {
                this.onmessage?.({
                  data: { type: 'progress', value: step / total }
                });
              }
            }, step * 250)
          );
        }
        this.timers.push(
          setTimeout(() => {
            if (!this.terminated) {
              this.onmessage?.({
                data: { type: 'done', bytes: new ArrayBuffer(8) }
              });
            }
          }, total * 250 + 250)
        );
      }

      terminate(): void {
        this.terminated = true;
        for (const timer of this.timers) {
          clearTimeout(timer);
        }
        this.timers = [];
        const record = records.find((entry) => entry.worker === this);
        if (record) {
          record.terminated = true;
        }
      }
    }

    window.Worker = SlowWorker as unknown as typeof Worker;
  });

  let downloads = 0;
  page.on('download', () => {
    downloads += 1;
  });

  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'gif');
  await expect(page.getByTestId('loading-gif')).toBeVisible();
  await expect(page.getByTestId('progress-gif')).toHaveAttribute(
    'aria-valuenow',
    '25',
    { timeout: 5000 }
  );

  await page.evaluate(() => {
    const holder = window as unknown as {
      __s4Timing: { click: number; idle: number };
    };
    holder.__s4Timing = { click: 0, idle: 0 };
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('[data-testid="cancel-gif"]')) {
          holder.__s4Timing.click = performance.now();
        }
      },
      true
    );
    const observer = new MutationObserver(() => {
      if (
        holder.__s4Timing.click > 0 &&
        holder.__s4Timing.idle === 0 &&
        document.querySelector('[data-testid="idle-gif"]')
      ) {
        holder.__s4Timing.idle = performance.now();
      }
    });
    observer.observe(document.body, { subtree: true, childList: true });
  });

  await page.getByTestId('cancel-gif').click();
  await expect(page.getByTestId('idle-gif')).toBeVisible();
  await expect(page.getByTestId('result-notice')).toHaveText(
    copy.resultCancelled('GIF')
  );
  await expect(page.getByTestId('ready-gif')).toHaveCount(0);
  expect(downloads).toBe(0);

  const timing = await page.evaluate(
    () =>
      (
        window as unknown as {
          __s4Timing: { click: number; idle: number };
        }
      ).__s4Timing
  );
  expect(timing.click).toBeGreaterThan(0);
  expect(timing.idle - timing.click).toBeLessThanOrEqual(500);

  const readWorkers = (): Promise<Array<{ terminated: boolean }>> =>
    page.evaluate(() =>
      (
        window as unknown as {
          __s4FakeWorkers: Array<{ terminated: boolean }>;
        }
      ).__s4FakeWorkers.map((entry) => ({ terminated: entry.terminated }))
    );

  const afterCancelWorkers = await readWorkers();
  expect(afterCancelWorkers).toEqual([{ terminated: true }]);
  const progressAfterCancel = await readProgressObserver(page);
  expect(progressAfterCancel.gif).toContain(0);
  expect(progressAfterCancel.gif).toContain(25);

  await page.getByTestId('start-gif').click();
  await expect(page.getByTestId('loading-gif')).toBeVisible();
  await expect(page.getByTestId('progress-gif')).toHaveAttribute(
    'aria-valuenow',
    '25',
    { timeout: 5000 }
  );
  const restartedWorkers = await readWorkers();
  expect(restartedWorkers).toEqual([
    { terminated: true },
    { terminated: false }
  ]);

  await closeResultDialog(page);
  await expect(page.getByTestId('open-result')).toBeFocused();
  const afterCloseWorkers = await readWorkers();
  expect(afterCloseWorkers).toEqual([
    { terminated: true },
    { terminated: true }
  ]);
  const resources = await readInstrumentation(page);
  expect(resources.activeUrls).toBe(0);
  expect(resources.workers).toBe(0);

  fs.writeFileSync(
    testInfo.outputPath('ac-23-gif-cancel.json'),
    `${JSON.stringify(
      {
        cancelMs: timing.idle - timing.click,
        progress: progressAfterCancel.gif,
        afterCancelWorkers,
        afterCloseWorkers,
        resources
      },
      null,
      2
    )}\n`
  );
});

test('AC-24 kegagalan GIF: worker error, Coba lagi, Worker tidak tersedia, fallback PNG', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await installExportInstrumentation(page);

  await page.evaluate(() => {
    const records: Array<{ terminated: boolean }> = [];
    (
      window as unknown as { __s4FailWorkers: typeof records }
    ).__s4FailWorkers = records;

    class FailingWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: ((event: { message?: string }) => void) | null = null;
      private record: { terminated: boolean };

      constructor() {
        this.record = { terminated: false };
        records.push(this.record);
      }

      postMessage(): void {
        setTimeout(() => {
          this.onmessage?.({ data: { type: 'error', message: 'gagal uji' } });
        }, 20);
      }

      terminate(): void {
        this.record.terminated = true;
      }
    }

    window.Worker = FailingWorker as unknown as typeof Worker;
  });

  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'gif');
  const error = page.getByTestId('error-gif');
  await expect(error).toBeVisible({ timeout: 10_000 });
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(error).toContainText(
    'GIF gagal dibuat. Coba lagi, atau unduh PNG.'
  );
  await expect(page.getByTestId('retry-gif')).toBeVisible();
  await expect(page.getByTestId('fallback-png-gif')).toHaveText('Unduh PNG');
  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-24-gif-error.png') });

  const failWorkers = await page.evaluate(() =>
    (
      window as unknown as {
        __s4FailWorkers: Array<{ terminated: boolean }>;
      }
    ).__s4FailWorkers.map((entry) => ({ ...entry }))
  );
  expect(failWorkers).toEqual([{ terminated: true }]);

  await page.evaluate(() => {
    const state = (window as unknown as { __s4: { realWorker: typeof Worker } })
      .__s4;
    window.Worker = state.realWorker;
  });
  await page.getByTestId('retry-gif').click();
  const ready = await waitForTabReady(page, 'gif', 15_000);
  expect(Number(await ready.getAttribute('data-bytes'))).toBeGreaterThan(1000);

  await closeResultDialog(page);
  await page.evaluate(() => {
    Object.defineProperty(window, 'Worker', {
      value: undefined,
      configurable: true,
      writable: true
    });
  });
  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'gif');
  await expect(page.getByTestId('error-gif')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('error-gif')).toContainText(
    'GIF gagal dibuat. Coba lagi, atau unduh PNG.'
  );

  const { buffer, suggestedFilename, failure } = await clickAndCaptureDownload(
    page,
    'fallback-png-gif',
    testInfo.outputPath('maybooth-strip-4-fallback.png')
  );
  expect(failure).toBeNull();
  expect(suggestedFilename).toBe('maybooth-strip-4.png');
  const header = parsePng(buffer);
  expect(header).toMatchObject({
    signature: true,
    width: 900,
    height: 2700,
    bitDepth: 8,
    colorType: 6
  });

  fs.writeFileSync(
    testInfo.outputPath('ac-24-gif-fallback.json'),
    `${JSON.stringify({ failWorkers, header, suggestedFilename }, null, 2)}\n`
  );
});

test('AC-24 kegagalan video: MediaRecorder melempar, stream dihentikan, retry; tidak tersedia -> fallback PNG', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await installExportInstrumentation(page);

  await page.evaluate(() => {
    const RealRecorder = window.MediaRecorder;
    (
      window as unknown as { __s4RealMediaRecorder: typeof MediaRecorder }
    ).__s4RealMediaRecorder = RealRecorder;

    class ThrowingRecorder {
      static isTypeSupported(mime: string): boolean {
        return RealRecorder.isTypeSupported(mime);
      }

      constructor() {
        throw new Error('MediaRecorder gagal dibuat.');
      }
    }

    window.MediaRecorder = ThrowingRecorder as unknown as typeof MediaRecorder;
  });

  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'video');
  const error = page.getByTestId('error-video');
  await expect(error).toBeVisible({ timeout: 10_000 });
  await expect(error).toContainText(
    'Video gagal dibuat. Coba lagi, atau unduh PNG.'
  );

  const afterFail = await readInstrumentation(page);
  expect(afterFail.streams).toBeGreaterThan(0);
  expect(afterFail.endedStreams).toBe(afterFail.streams);
  expect(afterFail.liveTracks).toBe(0);
  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-24-video-error.png') });

  await page.evaluate(() => {
    const real = (
      window as unknown as { __s4RealMediaRecorder: typeof MediaRecorder }
    ).__s4RealMediaRecorder;
    window.MediaRecorder = real;
  });
  await page.getByTestId('retry-video').click();
  const ready = await waitForTabReady(page, 'video', 20_000);
  expect(Number(await ready.getAttribute('data-encode-ms'))).toBeLessThanOrEqual(
    10_000
  );

  await closeResultDialog(page);
  await page.evaluate(() => {
    Object.defineProperty(window, 'MediaRecorder', {
      value: undefined,
      configurable: true,
      writable: true
    });
  });
  await openResultDialog(page);
  await waitForPhotoReady(page);
  await selectResultTab(page, 'video');
  await expect(page.getByTestId('error-video')).toBeVisible({ timeout: 10_000 });
  const { buffer, suggestedFilename, failure } = await clickAndCaptureDownload(
    page,
    'fallback-png-video',
    testInfo.outputPath('maybooth-strip-4-video-fallback.png')
  );
  expect(failure).toBeNull();
  expect(suggestedFilename).toBe('maybooth-strip-4.png');
  const header = parsePng(buffer);
  expect(header).toMatchObject({
    signature: true,
    width: 900,
    height: 2700,
    colorType: 6
  });

  fs.writeFileSync(
    testInfo.outputPath('ac-24-video-fallback.json'),
    `${JSON.stringify({ afterFail, header, suggestedFilename }, null, 2)}\n`
  );
});

test('AC-24 kegagalan PNG menampilkan pesan dan Coba lagi memulihkan', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await page.evaluate(() => {
    const proto = HTMLCanvasElement.prototype;
    (
      window as unknown as { __s4RealToBlob: typeof proto.toBlob }
    ).__s4RealToBlob = proto.toBlob;
    proto.toBlob = function failingToBlob(
      this: HTMLCanvasElement,
      callback: BlobCallback
    ): void {
      callback(null);
    } as typeof proto.toBlob;
  });

  await openResultDialog(page);
  const error = page.getByTestId('error-photo');
  await expect(error).toBeVisible({ timeout: 10_000 });
  await expect(error).toContainText('PNG gagal dibuat. Coba lagi.');
  await expect(page.getByTestId('retry-photo')).toBeVisible();
  await expect(page.getByTestId('fallback-png-photo')).toHaveCount(0);
  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-24-png-error.png') });

  await page.evaluate(() => {
    const real = (
      window as unknown as {
        __s4RealToBlob: typeof HTMLCanvasElement.prototype.toBlob;
      }
    ).__s4RealToBlob;
    HTMLCanvasElement.prototype.toBlob = real;
  });
  await page.getByTestId('retry-photo').click();
  const ready = await waitForPhotoReady(page);
  expect(Number(await ready.getAttribute('data-bytes'))).toBeGreaterThan(1000);
});

test('AC-25 Web Share: mengirim File benar, AbortError bukan galat, galat menampilkan panduan', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);

  await page.evaluate(() => {
    interface ShareState {
      calls: Array<{
        title: string;
        files: Array<{ name: string; type: string; size: number }>;
      }>;
      mode: 'resolve' | 'abort' | 'fail';
    }
    const state: ShareState = { calls: [], mode: 'resolve' };
    (window as unknown as { __s4Share: ShareState }).__s4Share = state;

    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data?: { files?: File[] }) =>
        Array.isArray(data?.files) &&
        data.files.length === 1 &&
        data.files[0] instanceof File
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { title?: string; files?: File[] }) => {
        state.calls.push({
          title: data.title ?? '',
          files: (data.files ?? []).map((file) => ({
            name: file.name,
            type: file.type,
            size: file.size
          }))
        });
        if (state.mode === 'abort') {
          throw new DOMException('Dibatalkan pengguna', 'AbortError');
        }
        if (state.mode === 'fail') {
          throw new DOMException('Tidak diizinkan', 'NotAllowedError');
        }
      }
    });
  });

  const readShare = (): Promise<{
    calls: Array<{
      title: string;
      files: Array<{ name: string; type: string; size: number }>;
    }>;
    mode: string;
  }> =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __s4Share: {
              calls: Array<{
                title: string;
                files: Array<{ name: string; type: string; size: number }>;
              }>;
              mode: string;
            };
          }
        ).__s4Share
    );

  await openResultDialog(page);
  await waitForPhotoReady(page);
  const sharePhoto = page.getByTestId('share-photo');
  await expect(sharePhoto).toBeVisible();
  await expect(sharePhoto).toHaveText('Bagikan');
  await sharePhoto.click();
  await expect.poll(async () => (await readShare()).calls.length).toBe(1);
  let share = await readShare();
  expect(share.calls[0]?.title).toBe('Strip Maybooth');
  expect(share.calls[0]?.files[0]?.name).toBe('maybooth-strip-4.png');
  expect(share.calls[0]?.files[0]?.type).toBe('image/png');
  expect(share.calls[0]?.files[0]?.size ?? 0).toBeGreaterThan(1000);
  await expect(page.getByTestId('result-share-error')).toHaveCount(0);
  await expect(page.getByTestId('save-guide')).toHaveCount(0);

  await page.evaluate(() => {
    (
      window as unknown as { __s4Share: { mode: string } }
    ).__s4Share.mode = 'abort';
  });
  await sharePhoto.click();
  await expect.poll(async () => (await readShare()).calls.length).toBe(2);
  await expect(page.getByTestId('result-share-error')).toHaveCount(0);
  await expect(page.getByTestId('save-guide')).toHaveCount(0);

  await page.evaluate(() => {
    (
      window as unknown as { __s4Share: { mode: string } }
    ).__s4Share.mode = 'fail';
  });
  await sharePhoto.click();
  const shareError = page.getByTestId('result-share-error');
  await expect(shareError).toBeVisible();
  await expect(shareError).toHaveText(copy.resultShareFailed);
  const guide = page.getByTestId('save-guide');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText(copy.resultGuideTitle);
  await expect(guide).toContainText(copy.resultGuideDesktop);
  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-25-share-guide.png') });

  await page.evaluate(() => {
    (
      window as unknown as { __s4Share: { mode: string } }
    ).__s4Share.mode = 'resolve';
  });
  await selectResultTab(page, 'gif');
  await waitForTabReady(page, 'gif');
  const shareGif = page.getByTestId('share-gif');
  await expect(shareGif).toBeVisible();
  await shareGif.click();
  await expect.poll(async () => (await readShare()).calls.length).toBe(4);
  share = await readShare();
  expect(share.calls[3]?.files[0]?.name).toBe('maybooth-strip-4.gif');
  expect(share.calls[3]?.files[0]?.type).toBe('image/gif');
  expect(share.calls[3]?.files[0]?.size ?? 0).toBeGreaterThan(1000);

  fs.writeFileSync(
    testInfo.outputPath('ac-25-share.json'),
    `${JSON.stringify(share, null, 2)}\n`
  );
});

test('AC-25 tanpa Web Share: unduhan berfungsi, panduan tersedia, unduhan terblokir menampilkan panduan', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await openResultDialog(page);
  await waitForPhotoReady(page);

  await expect(page.getByTestId('share-photo')).toHaveCount(0);
  await expect(
    page.getByText(copy.resultShareUnsupported, { exact: true })
  ).toBeVisible();
  const toggle = page.getByTestId('guide-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const guide = page.getByTestId('save-guide');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText(copy.resultGuideTitle);
  await expect(guide).toContainText(copy.resultGuideAlways);
  await expect(guide).toContainText(copy.resultGuideDesktop);
  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-25-guide-desktop.png') });
  await toggle.click();
  await expect(guide).toHaveCount(0);

  const normal = await clickAndCaptureDownload(
    page,
    'download-photo',
    testInfo.outputPath('maybooth-strip-4-normal.png')
  );
  expect(normal.failure).toBeNull();
  expect(parsePng(normal.buffer)).toMatchObject({
    signature: true,
    width: 900,
    height: 2700
  });

  let extraDownloads = 0;
  page.on('download', () => {
    extraDownloads += 1;
  });
  await page.evaluate(() => {
    const original = HTMLAnchorElement.prototype.click;
    (
      window as unknown as { __s4RealAnchorClick: typeof original }
    ).__s4RealAnchorClick = original;
    HTMLAnchorElement.prototype.click = function blockedClick(
      this: HTMLAnchorElement
    ): void {
      if (this.hasAttribute('download')) {
        throw new DOMException('Diblokir', 'NotAllowedError');
      }
      original.call(this);
    };
  });

  await page.getByTestId('download-photo').click();
  const error = page.getByTestId('result-share-error');
  await expect(error).toBeVisible();
  await expect(error).toHaveText(copy.resultDownloadFailed);
  await expect(page.getByTestId('save-guide')).toBeVisible();
  await expect(page.getByTestId('save-guide')).toContainText(
    copy.resultGuideAlways
  );
  expect(extraDownloads).toBe(0);
  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-25-download-blocked.png') });

  fs.writeFileSync(
    testInfo.outputPath('ac-25-fallback.json'),
    `${JSON.stringify(
      { guideText: await guide.count(), extraDownloads, error: await error.innerText() },
      null,
      2
    )}\n`
  );
});

test('AC-25 panduan peramban dalam aplikasi dan perangkat sentuh', async ({
  browser
}, testInfo) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:4173',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0.0.0',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    permissions: ['camera'],
    acceptDownloads: true
  });
  const page = await context.newPage();
  try {
    await uploadCount(page, 4);
    await openResultDialog(page);
    await waitForPhotoReady(page);
    await page.getByTestId('guide-toggle').click();
    const guide = page.getByTestId('save-guide');
    await expect(guide).toBeVisible();
    await expect(guide).toContainText(copy.resultGuideInApp);
    await expect(guide).toContainText(copy.resultGuideTouch);
    await expect(guide).not.toContainText(copy.resultGuideDesktop);

    const box = await page.getByTestId('result-dialog').boundingBox();
    expect(box).not.toBeNull();
    expect(box?.width ?? 9999).toBeLessThanOrEqual(390);

    await page
      .getByTestId('result-dialog')
      .screenshot({ path: testInfo.outputPath('ac-25-guide-inapp-touch.png') });

    const axe = await new AxeBuilder({ page }).analyze();
    const critical = axe.violations.filter(
      (violation) => violation.impact === 'critical'
    );
    expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

    fs.writeFileSync(
      testInfo.outputPath('ac-25-inapp-touch.json'),
      `${JSON.stringify(
        {
          userAgent: await page.evaluate(() => navigator.userAgent),
          maxTouchPoints: await page.evaluate(() => navigator.maxTouchPoints),
          guideText: await guide.innerText(),
          axeCritical: critical.length
        },
        null,
        2
      )}\n`
    );
  } finally {
    await context.close();
  }
});

test('AC-23/AC-25 aksesibilitas dialog: axe, keyboard tab, fokus, Esc, scroll lock, GIF toggle', async ({
  page
}, testInfo) => {
  test.setTimeout(60_000);
  await uploadCount(page, 4);
  await openResultDialog(page);
  await waitForPhotoReady(page);

  const dialog = page.getByTestId('result-dialog');
  await expect(
    page.getByRole('dialog', { name: 'Strip kamu sudah jadi.' })
  ).toBeVisible();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  expect(
    await page.evaluate(
      () =>
        document
          .querySelector('[data-testid="result-dialog"]')
          ?.contains(document.activeElement) ?? false
    )
  ).toBe(true);

  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(
      () =>
        document
          .querySelector('[data-testid="result-dialog"]')
          ?.contains(document.activeElement) ?? false
    );
    expect(inside, `Tab ke-${index + 1} tetap di dalam dialog`).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(
    await page.evaluate(
      () =>
        document
          .querySelector('[data-testid="result-dialog"]')
          ?.contains(document.activeElement) ?? false
    )
  ).toBe(true);

  let axe = await new AxeBuilder({ page }).analyze();
  let critical = axe.violations.filter(
    (violation) => violation.impact === 'critical'
  );
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  await page.getByTestId('result-tab-photo').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('result-tab-gif')).toBeFocused();
  await expect(page.getByTestId('result-tab-gif')).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(page.getByTestId('result-panel-gif')).toHaveAttribute(
    'aria-labelledby',
    'result-tab-gif'
  );
  await waitForTabReady(page, 'gif');

  const gifPreview = page.getByTestId('result-gif-preview');
  await expect(gifPreview).toHaveAttribute('data-gif-state', 'playing');
  const toggle = page.getByTestId('gif-toggle');
  await expect(toggle).toHaveText('Jeda');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const playingSrc = await gifPreview.getAttribute('src');
  await toggle.click();
  await expect(toggle).toHaveText('Putar');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(gifPreview).toHaveAttribute('data-gif-state', 'paused');
  await expect(page.getByTestId('result-notice')).toHaveText(
    copy.resultGifPaused
  );
  const pausedSrc = await gifPreview.getAttribute('src');
  expect(pausedSrc).not.toBe(playingSrc);
  await toggle.click();
  await expect(toggle).toHaveText('Jeda');
  await expect(page.getByTestId('result-notice')).toHaveText(
    copy.resultGifPlaying
  );
  await page
    .getByTestId('result-dialog')
    .screenshot({ path: testInfo.outputPath('ac-25-dialog-gif-controls.png') });

  await page.getByTestId('guide-toggle').click();
  await expect(page.getByTestId('save-guide')).toBeVisible();
  axe = await new AxeBuilder({ page }).analyze();
  critical = axe.violations.filter(
    (violation) => violation.impact === 'critical'
  );
  expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);

  await page.getByTestId('result-tab-gif').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('result-tab-photo')).toBeFocused();
  await expect(page.getByTestId('result-tab-photo')).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await waitForPhotoReady(page);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('open-result')).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

  fs.writeFileSync(
    testInfo.outputPath('ac-25-a11y.json'),
    `${JSON.stringify(
      {
        critical: [],
        remainingAxe: axe.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact
        })),
        focusRestored: true
      },
      null,
      2
    )}\n`
  );
});

test.describe('prefers-reduced-motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('AC-21/AC-23 GIF mulai dijeda saat prefers-reduced-motion: reduce', async ({
    page
  }) => {
    test.setTimeout(60_000);
    await uploadCount(page, 4);
    await openResultDialog(page);
    await waitForPhotoReady(page);
    await selectResultTab(page, 'gif');
    await waitForTabReady(page, 'gif');
    expect(
      await page.evaluate(
        () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
    ).toBe(true);
    const preview = page.getByTestId('result-gif-preview');
    await expect(preview).toHaveAttribute('data-gif-state', 'paused');
    const toggle = page.getByTestId('gif-toggle');
    await expect(toggle).toHaveText('Putar');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(preview).toHaveAttribute('data-gif-state', 'playing');
    await expect(toggle).toHaveText('Jeda');
    await expect(page.getByTestId('result-notice')).toHaveText(
      copy.resultGifPlaying
    );
  });
});

test('AC-23 memori: pertumbuhan heap <= 1 MiB setelah 5 siklus GIF dan resource stabil', async ({
  page,
  context
}, testInfo) => {
  test.setTimeout(120_000);
  await uploadCount(page, 4);
  await installExportInstrumentation(page);

  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.enable');

  async function measure(): Promise<{
    jsHeapUsed: number | null;
    jsHeapTotal: number | null;
    documents: number | null;
    nodes: number | null;
    listeners: number | null;
  }> {
    await cdp.send('HeapProfiler.collectGarbage');
    await page.evaluate(
      () => new Promise((resolve) => setTimeout(resolve, 0))
    );
    await cdp.send('HeapProfiler.collectGarbage');
    const { metrics } = await cdp.send('Performance.getMetrics');
    const values = Object.fromEntries(
      metrics.map(({ name, value }) => [name, value])
    );
    return {
      jsHeapUsed: values.JSHeapUsedSize ?? null,
      jsHeapTotal: values.JSHeapTotalSize ?? null,
      documents: values.Documents ?? null,
      nodes: values.Nodes ?? null,
      listeners: values.JSEventListeners ?? null
    };
  }

  const memoryBefore = await measure();
  const cycles: Array<{
    cycle: number;
    encodeMs: number;
    metrics: {
      jsHeapUsed: number | null;
      jsHeapTotal: number | null;
      documents: number | null;
      nodes: number | null;
      listeners: number | null;
    };
    resources: Awaited<ReturnType<typeof readInstrumentation>>;
  }> = [];

  for (let cycle = 1; cycle <= 5; cycle += 1) {
    await openResultDialog(page);
    await waitForPhotoReady(page);
    await selectResultTab(page, 'gif');
    const ready = await waitForTabReady(page, 'gif', 15_000);
    const encodeMs = Number(await ready.getAttribute('data-encode-ms'));
    expect(encodeMs).toBeGreaterThan(0);
    expect(encodeMs).toBeLessThanOrEqual(8000);
    await closeResultDialog(page);
    await expect(page.getByTestId('open-result')).toBeFocused();

    const resources = await readInstrumentation(page);
    expect(resources.activeUrls).toBe(0);
    expect(resources.workers).toBe(cycle);
    expect(resources.terminatedWorkers).toBe(cycle);

    cycles.push({ cycle, encodeMs, metrics: await measure(), resources });
  }

  const first = cycles[0];
  const last = cycles[cycles.length - 1];
  if (!first || !last) {
    throw new Error('Siklus memori tidak lengkap.');
  }
  const growth = (last.metrics.jsHeapUsed ?? 0) - (first.metrics.jsHeapUsed ?? 0);
  const totalGrowth =
    (last.metrics.jsHeapUsed ?? 0) - (memoryBefore.jsHeapUsed ?? 0);
  const thresholdBytes = 1024 * 1024;

  expect(growth).toBeLessThanOrEqual(thresholdBytes);
  expect(last.metrics.documents).toBe(first.metrics.documents);
  expect(last.metrics.nodes).toBe(first.metrics.nodes);
  expect(last.metrics.listeners).toBe(first.metrics.listeners);

  fs.writeFileSync(
    testInfo.outputPath('ac-23-memory.json'),
    `${JSON.stringify(
      {
        method:
          'CDP HeapProfiler.collectGarbage (2x) + Performance.getMetrics',
        before: memoryBefore,
        cycles,
        growthAfterFirstBytes: growth,
        growthAfterFirstMiB: growth / (1024 * 1024),
        totalGrowthBytes: totalGrowth,
        thresholdBytes,
        documentsStable: last.metrics.documents === first.metrics.documents,
        nodesStable: last.metrics.nodes === first.metrics.nodes,
        listenersStable: last.metrics.listeners === first.metrics.listeners
      },
      null,
      2
    )}\n`
  );
});
