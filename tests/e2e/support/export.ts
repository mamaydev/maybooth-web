import { expect, type Download, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

export const S4_MARKER = 'S4_SYNTHETIC_MEDIA_MARKER_9b3f';

export type ResultTab = 'photo' | 'gif' | 'video';

export async function openResultDialog(page: Page): Promise<void> {
  const trigger = page.getByTestId('open-result');
  await expect(trigger).toBeEnabled({ timeout: 60_000 });
  await trigger.click();
  await expect(page.getByTestId('result-dialog')).toBeVisible();
  await expect(
    page.getByRole('dialog', { name: 'Strip kamu sudah jadi.' })
  ).toBeVisible();
}

export async function waitForTabReady(
  page: Page,
  tab: ResultTab,
  timeout = 20_000
): Promise<Locator> {
  const ready = page.getByTestId(`ready-${tab}`);
  await expect(ready).toBeVisible({ timeout });
  return ready;
}

export async function waitForPhotoReady(page: Page): Promise<Locator> {
  const ready = await waitForTabReady(page, 'photo', 15_000);
  await expect(page.getByTestId('result-photo-preview')).toBeVisible();
  return ready;
}

export async function selectResultTab(
  page: Page,
  tab: ResultTab
): Promise<void> {
  const button = page.getByTestId(`result-tab-${tab}`);
  await button.click();
  await expect(button).toHaveAttribute('aria-selected', 'true');
}

export async function closeResultDialog(page: Page): Promise<void> {
  await page.getByTestId('result-close').click();
  await expect(page.getByTestId('result-dialog')).toBeHidden();
}

export async function saveDownload(
  download: Download,
  targetPath: string
): Promise<{
  buffer: Buffer;
  suggestedFilename: string;
  failure: string | null;
}> {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  await download.saveAs(targetPath);
  const buffer = fs.readFileSync(targetPath);
  return {
    buffer,
    suggestedFilename: download.suggestedFilename(),
    failure: await download.failure()
  };
}

export async function clickAndCaptureDownload(
  page: Page,
  testId: string,
  targetPath: string
): Promise<{
  buffer: Buffer;
  suggestedFilename: string;
  failure: string | null;
}> {
  const event = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByTestId(testId).click();
  const download = await event;
  return saveDownload(download, targetPath);
}

export interface PngHeader {
  signature: boolean;
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  bytes: number;
}

export function parsePng(buffer: Buffer): PngHeader {
  const signature =
    buffer.length > 8 &&
    buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  return {
    signature,
    width: buffer.length >= 24 ? buffer.readUInt32BE(16) : 0,
    height: buffer.length >= 24 ? buffer.readUInt32BE(20) : 0,
    bitDepth: buffer.length >= 26 ? (buffer[24] ?? 0) : 0,
    colorType: buffer.length >= 26 ? (buffer[25] ?? 0) : 0,
    bytes: buffer.length
  };
}

export interface GifStructure {
  header: string;
  gif89a: boolean;
  width: number;
  height: number;
  frames: number;
  frameWidths: number[];
  frameHeights: number[];
  delaysMs: number[];
  loopCount: number | null;
  bytes: number;
}

/** Parser struktur GIF minimal untuk memverifikasi frame, delay, dan loop. */
export function parseGif(buffer: Buffer): GifStructure {
  const header = buffer.subarray(0, 6).toString('latin1');
  const gif89a = header === 'GIF89a';
  const width = buffer.length >= 10 ? buffer.readUInt16LE(6) : 0;
  const height = buffer.length >= 10 ? buffer.readUInt16LE(8) : 0;
  const frameWidths: number[] = [];
  const frameHeights: number[] = [];
  const delaysMs: number[] = [];
  let loopCount: number | null = null;

  if (buffer.length >= 13) {
    const packed = buffer[10] ?? 0;
    let position = 13;
    if (packed & 0x80) {
      position += 3 * (1 << ((packed & 0x07) + 1));
    }

    const skipSubBlocks = (): void => {
      while (position < buffer.length) {
        const size = buffer[position] ?? 0;
        position += 1;
        if (size === 0) {
          return;
        }
        position += size;
      }
    };

    while (position < buffer.length) {
      const marker = buffer[position];
      if (marker === 0x3b) {
        break;
      }
      if (marker === 0x21) {
        const label = buffer[position + 1] ?? 0;
        position += 2;
        if (label === 0xf9 && position + 4 < buffer.length) {
          const size = buffer[position] ?? 0;
          if (size >= 4 && buffer[position + 1 + size] === 0) {
            const delayCs = buffer.readUInt16LE(position + 2);
            delaysMs.push(delayCs * 10);
          }
        } else if (label === 0xff && position + 12 <= buffer.length) {
          const size = buffer[position] ?? 0;
          if (size === 11) {
            const appId = buffer
              .subarray(position + 1, position + 12)
              .toString('latin1');
            if (appId === 'NETSCAPE2.0') {
              const subSize = buffer[position + 12] ?? 0;
              if (subSize >= 3 && buffer[position + 13] === 1) {
                loopCount = buffer.readUInt16LE(position + 14);
              }
            }
          }
        }
        skipSubBlocks();
        continue;
      }
      if (marker === 0x2c) {
        if (position + 10 > buffer.length) {
          break;
        }
        const frameWidth = buffer.readUInt16LE(position + 5);
        const frameHeight = buffer.readUInt16LE(position + 7);
        const imagePacked = buffer[position + 9] ?? 0;
        frameWidths.push(frameWidth);
        frameHeights.push(frameHeight);
        position += 10;
        if (imagePacked & 0x80) {
          position += 3 * (1 << ((imagePacked & 0x07) + 1));
        }
        position += 1; // LZW minimum code size
        skipSubBlocks();
        continue;
      }
      position += 1;
    }
  }

  return {
    header,
    gif89a,
    width,
    height,
    frames: frameWidths.length,
    frameWidths,
    frameHeights,
    delaysMs,
    loopCount,
    bytes: buffer.length
  };
}

interface ImageDecoderTrackLike {
  frameCount: number;
}

interface ImageDecoderLike {
  tracks: { ready: Promise<void>; selectedTrack: ImageDecoderTrackLike };
  decode(options: {
    frameIndex: number;
  }): Promise<{
    image: {
      duration?: number | null;
      displayWidth?: number;
      displayHeight?: number;
      codedWidth?: number;
      codedHeight?: number;
      close(): void;
    };
  }>;
  close(): void;
}

export async function decodeGifInPage(
  page: Page,
  buffer: Buffer
): Promise<{
  frameCount: number;
  durationMs: number;
  width: number;
  height: number;
}> {
  const base64 = buffer.toString('base64');
  return page.evaluate(async (b64) => {
    const decoderCtor = (
      globalThis as unknown as { ImageDecoder?: new (init: {
        data: Uint8Array;
        type: string;
      }) => ImageDecoderLike }
    ).ImageDecoder;
    if (!decoderCtor) {
      throw new Error('ImageDecoder tidak tersedia.');
    }
    const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
    const decoder = new decoderCtor({ data: bytes, type: 'image/gif' });
    try {
      await decoder.tracks.ready;
      const frameCount = decoder.tracks.selectedTrack.frameCount;
      let durationUs = 0;
      let width = 0;
      let height = 0;
      for (let index = 0; index < frameCount; index += 1) {
        const { image } = await decoder.decode({ frameIndex: index });
        durationUs += image.duration ?? 0;
        if (index === 0) {
          width = image.displayWidth ?? image.codedWidth ?? 0;
          height = image.displayHeight ?? image.codedHeight ?? 0;
        }
        image.close();
      }
      return { frameCount, durationMs: durationUs / 1000, width, height };
    } finally {
      decoder.close();
    }
  }, base64);
}

export async function comparePngToPreview(
  page: Page,
  buffer: Buffer
): Promise<{
  width: number;
  height: number;
  differing: number;
  maxChannelDelta: number;
  bytes: number;
}> {
  const base64 = buffer.toString('base64');
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'image/png' });
    const bitmap = await createImageBitmap(blob);
    const preview = document.querySelector(
      '[data-testid="strip-preview-canvas"]'
    ) as HTMLCanvasElement | null;
    if (!preview) {
      throw new Error('Kanvas pratinjau tidak ditemukan.');
    }
    const previewContext = preview.getContext('2d');
    if (!previewContext) {
      throw new Error('Konteks pratinjau tidak tersedia.');
    }
    const before = previewContext.getImageData(
      0,
      0,
      preview.width,
      preview.height
    ).data;
    const decoded = document.createElement('canvas');
    decoded.width = bitmap.width;
    decoded.height = bitmap.height;
    const decodedContext = decoded.getContext('2d');
    if (!decodedContext) {
      throw new Error('Konteks dekode tidak tersedia.');
    }
    decodedContext.drawImage(bitmap, 0, 0);
    const after = decodedContext.getImageData(
      0,
      0,
      bitmap.width,
      bitmap.height
    ).data;

    let differing = 0;
    let maxChannelDelta = 0;
    if (before.length === after.length) {
      for (let offset = 0; offset < before.length; offset += 4) {
        let delta = 0;
        for (let channel = 0; channel < 4; channel += 1) {
          delta = Math.max(
            delta,
            Math.abs(
              (before[offset + channel] ?? 0) - (after[offset + channel] ?? 0)
            )
          );
        }
        if (delta > 0) {
          differing += 1;
          maxChannelDelta = Math.max(maxChannelDelta, delta);
        }
      }
    } else {
      differing = Math.abs(before.length - after.length);
    }
    const width = bitmap.width;
    const height = bitmap.height;
    bitmap.close();
    return { width, height, differing, maxChannelDelta, bytes: blob.size };
  }, base64);
}

export async function decodeVideoInPage(
  page: Page,
  buffer: Buffer,
  mime: string
): Promise<{
  width: number;
  height: number;
  duration: number;
}> {
  const base64 = buffer.toString('base64');
  return page.evaluate(
    async ({ b64, type }) => {
      const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
      const blob = new Blob([bytes], { type });
      const url = URL.createObjectURL(blob);
      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'metadata';
      video.src = url;
      try {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('Metadata video melewati batas waktu.')),
            15_000
          );
          video.onloadedmetadata = () => {
            clearTimeout(timer);
            resolve();
          };
          video.onerror = () => {
            clearTimeout(timer);
            reject(new Error('Video tidak dapat didekode.'));
          };
        });
        let duration = video.duration;
        if (!Number.isFinite(duration)) {
          video.currentTime = 1e9;
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 800);
            video.ontimeupdate = () => {
              clearTimeout(timer);
              resolve();
            };
          });
          duration = video.duration;
        }
        return {
          width: video.videoWidth,
          height: video.videoHeight,
          duration
        };
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    { b64: base64, type: mime }
  );
}

export async function readVideoElement(
  locator: Locator
): Promise<{
  width: number;
  height: number;
  duration: number;
  paused: boolean;
  muted: boolean;
  controls: boolean;
  playsInline: boolean;
  autoplay: boolean;
}> {
  return locator.evaluate(async (element) => {
    const video = element as HTMLVideoElement;
    if (video.readyState < 1) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Metadata video elemen melewati batas waktu.')),
          10_000
        );
        video.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Elemen video gagal dimuat.'));
        };
      });
    }
    return {
      width: video.videoWidth,
      height: video.videoHeight,
      duration: video.duration,
      paused: video.paused,
      muted: video.muted,
      controls: video.controls,
      playsInline: video.playsInline,
      autoplay: video.autoplay
    };
  });
}

export async function installProgressObserver(page: Page): Promise<void> {
  await page.evaluate(() => {
    const store = {
      gif: [] as number[],
      video: [] as number[]
    };
    (window as unknown as { __s4Progress: typeof store }).__s4Progress = store;
    const record = (format: 'gif' | 'video'): void => {
      const element = document.querySelector(
        `[data-testid="progress-${format}"]`
      );
      if (!element) {
        return;
      }
      const raw = element.getAttribute('aria-valuenow');
      if (raw === null) {
        return;
      }
      const value = Number(raw);
      const list = store[format];
      if (list[list.length - 1] !== value) {
        list.push(value);
      }
    };
    const observer = new MutationObserver(() => {
      record('gif');
      record('video');
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-valuenow']
    });
    (window as unknown as { __s4ProgressObserver: MutationObserver })
      .__s4ProgressObserver = observer;
  });
}

export async function readProgressObserver(page: Page): Promise<{
  gif: number[];
  video: number[];
}> {
  return page.evaluate(
    () =>
      (
        window as unknown as { __s4Progress?: { gif: number[]; video: number[] } }
      ).__s4Progress ?? { gif: [], video: [] }
  );
}

export async function installExportInstrumentation(page: Page): Promise<void> {
  await page.evaluate(() => {
    interface S4Instrumentation {
      createdUrls: string[];
      revokedUrls: string[];
      workers: Array<{ terminated: boolean }>;
      streams: MediaStream[];
      realWorker: typeof Worker;
    }
    const state: S4Instrumentation = {
      createdUrls: [],
      revokedUrls: [],
      workers: [],
      streams: [],
      realWorker: window.Worker
    };
    (window as unknown as { __s4: S4Instrumentation }).__s4 = state;

    const originalCreate = URL.createObjectURL.bind(URL);
    const originalRevoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (object: Blob | MediaSource): string => {
      const url = originalCreate(object);
      state.createdUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = (url: string): void => {
      state.revokedUrls.push(url);
      originalRevoke(url);
    };

    const originalCapture = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function captureStreamProxy(
      this: HTMLCanvasElement,
      ...args: Parameters<HTMLCanvasElement['captureStream']>
    ): MediaStream {
      const stream = originalCapture.apply(this, args);
      state.streams.push(stream);
      return stream;
    };

    const RealWorker = state.realWorker;
    const WorkerProxy = new Proxy(RealWorker, {
      construct(target, args) {
        const worker = new target(
          ...(args as ConstructorParameters<typeof Worker>)
        );
        const record = { terminated: false };
        state.workers.push(record);
        const originalTerminate = worker.terminate.bind(worker);
        worker.terminate = (): void => {
          record.terminated = true;
          originalTerminate();
        };
        return worker;
      }
    });
    window.Worker = WorkerProxy;
  });
}

export interface ExportInstrumentationSnapshot {
  createdUrls: number;
  revokedUrls: number;
  activeUrls: number;
  workers: number;
  terminatedWorkers: number;
  streams: number;
  endedStreams: number;
  liveTracks: number;
}

export async function readInstrumentation(
  page: Page
): Promise<ExportInstrumentationSnapshot> {
  return page.evaluate(() => {
    const state = (
      window as unknown as {
        __s4?: {
          createdUrls: string[];
          revokedUrls: string[];
          workers: Array<{ terminated: boolean }>;
          streams: MediaStream[];
        };
      }
    ).__s4;
    if (!state) {
      return {
        createdUrls: 0,
        revokedUrls: 0,
        activeUrls: 0,
        workers: 0,
        terminatedWorkers: 0,
        streams: 0,
        endedStreams: 0,
        liveTracks: 0
      };
    }
    const active = state.createdUrls.filter(
      (url) => !state.revokedUrls.includes(url)
    );
    const tracks = state.streams.flatMap((stream) => stream.getTracks());
    return {
      createdUrls: state.createdUrls.length,
      revokedUrls: state.revokedUrls.length,
      activeUrls: active.length,
      workers: state.workers.length,
      terminatedWorkers: state.workers.filter((worker) => worker.terminated)
        .length,
      streams: state.streams.length,
      endedStreams: state.streams.filter((stream) =>
        stream.getTracks().every((track) => track.readyState === 'ended')
      ).length,
      liveTracks: tracks.filter((track) => track.readyState === 'live').length
    };
  });
}

export async function waitForConditionInPage(
  page: Page,
  predicate: () => boolean,
  timeout = 10_000
): Promise<void> {
  await page.waitForFunction(predicate, undefined, { timeout, polling: 50 });
}
