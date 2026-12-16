import { describe, expect, it } from 'vitest';

import {
  MAX_FILE_BYTES,
  MAX_FILES,
  validateUploadBatch,
  type UploadCandidate
} from './validate';

function candidate(overrides: Partial<UploadCandidate> = {}): UploadCandidate {
  return {
    name: 'foto.png',
    type: 'image/png',
    size: 1024,
    ...overrides
  };
}

describe('validateUploadBatch', () => {
  it('menerima satu berkas valid', () => {
    const result = validateUploadBatch([candidate()], 0);
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected).toEqual([]);
  });

  it('menerima empat berkas valid', () => {
    const files = Array.from({ length: 4 }, (_, index) =>
      candidate({ name: `foto-${index}.png` })
    );
    const result = validateUploadBatch(files, 0);
    expect(result.accepted).toHaveLength(4);
    expect(result.rejected).toEqual([]);
  });

  it('menolak tipe yang tidak didukung', () => {
    const result = validateUploadBatch([candidate({ type: 'application/pdf' })], 0);
    expect(result.accepted).toEqual([]);
    expect(result.rejected[0]?.code).toBe('type');
  });

  it('menolak berkas melebihi batas ukuran', () => {
    const result = validateUploadBatch(
      [candidate({ size: MAX_FILE_BYTES + 1 })],
      0
    );
    expect(result.rejected[0]?.code).toBe('size');
  });

  it('menolak berkas yang melebihi sisa slot', () => {
    const files = Array.from({ length: 5 }, (_, index) =>
      candidate({ name: `foto-${index}.png` })
    );
    const result = validateUploadBatch(files, 0);
    expect(result.accepted).toHaveLength(MAX_FILES);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]?.code).toBe('count');
  });

  it('menghitung sisa slot dari frame yang sudah ada', () => {
    const files = [candidate({ name: 'a.png' }), candidate({ name: 'b.png' })];
    const result = validateUploadBatch(files, 3);
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected[0]?.code).toBe('count');
  });

  it('membedakan tipe salah dan jumlah berlebih dalam satu batch', () => {
    const files = [
      candidate({ name: 'a.png' }),
      candidate({ name: 'b.txt', type: 'text/plain' }),
      candidate({ name: 'c.png' })
    ];
    const result = validateUploadBatch(files, 0);
    expect(result.accepted.map((file) => file.name)).toEqual(['a.png', 'c.png']);
    expect(result.rejected[0]?.code).toBe('type');
  });
});
