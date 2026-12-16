/**
 * Pemuatan lazy MediaPipe Selfie Segmenter.
 *
 * Modul ini sengaja memakai dynamic import agar paket, WASM, dan model tidak
 * ikut dimuat saat halaman awal. Model dan WASM selalu same-origin.
 */

import type { ImageSegmenter } from '@mediapipe/tasks-vision';

import type { MaskData } from './photo-pipeline';

const WASM_PATH = '/mediapipe/wasm';
const MODEL_PATH = '/models/selfie_segmenter.tflite';
const LOAD_TIMEOUT_MS = 20_000;
const SEGMENT_TIMEOUT_MS = 5_000;

let resolved: ImageSegmenter | null = null;
let loading: Promise<ImageSegmenter> | null = null;

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    );
  });
}

async function createSegmenter(): Promise<ImageSegmenter> {
  const { FilesetResolver, ImageSegmenter: Segmenter } = await import(
    '@mediapipe/tasks-vision'
  );
  const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
  return Segmenter.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: MODEL_PATH,
      delegate: 'CPU'
    },
    runningMode: 'IMAGE',
    outputCategoryMask: true,
    outputConfidenceMasks: false
  });
}

export async function getSegmenter(): Promise<ImageSegmenter> {
  if (resolved) {
    return resolved;
  }
  if (!loading) {
    loading = withTimeout(
      createSegmenter(),
      LOAD_TIMEOUT_MS,
      'Model latar tidak selesai dimuat.'
    )
      .then((segmenter) => {
        resolved = segmenter;
        return segmenter;
      })
      .catch((error: unknown) => {
        loading = null;
        throw error;
      });
  }
  return loading;
}

export async function segmentPhoto(
  source: TexImageSource
): Promise<MaskData> {
  const segmenter = await getSegmenter();
  const result = await withTimeout(
    Promise.resolve().then(() => segmenter.segment(source)),
    SEGMENT_TIMEOUT_MS,
    'Pemrosesan latar melewati batas waktu.'
  );

  try {
    const categoryMask = result.categoryMask;
    if (!categoryMask) {
      throw new Error('Mask latar tidak tersedia.');
    }
    return {
      data: new Uint8Array(categoryMask.getAsUint8Array()),
      width: categoryMask.width,
      height: categoryMask.height
    };
  } finally {
    result.close();
  }
}
