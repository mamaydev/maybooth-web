export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILES = 4;

export interface UploadCandidate {
  name: string;
  type: string;
  size: number;
}

export type UploadRejectionCode = 'type' | 'size' | 'count' | 'decode';

export interface UploadRejection<T extends UploadCandidate = UploadCandidate> {
  file: T;
  code: Exclude<UploadRejectionCode, 'decode'>;
}

export interface UploadValidation<T extends UploadCandidate = UploadCandidate> {
  accepted: T[];
  rejected: UploadRejection<T>[];
}

export function isAcceptedImageType(type: string): type is AcceptedImageType {
  return (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(type);
}

/**
 * Memvalidasi sekumpulan berkas terhadap tipe, ukuran, dan sisa slot.
 * Berkas yang lolos masih perlu didekode sebelum dipakai sebagai frame.
 */
export function validateUploadBatch<T extends UploadCandidate>(
  files: readonly T[],
  existingCount: number,
  maxFiles = MAX_FILES
): UploadValidation<T> {
  const accepted: T[] = [];
  const rejected: UploadRejection<T>[] = [];
  const capacity = Math.max(0, maxFiles - existingCount);

  for (const file of files) {
    if (!isAcceptedImageType(file.type)) {
      rejected.push({ file, code: 'type' });
      continue;
    }
    if (file.size > MAX_FILE_BYTES) {
      rejected.push({ file, code: 'size' });
      continue;
    }
    if (accepted.length >= capacity) {
      rejected.push({ file, code: 'count' });
      continue;
    }
    accepted.push(file);
  }

  return { accepted, rejected };
}
