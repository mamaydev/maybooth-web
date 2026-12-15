import { describe, expect, it } from 'vitest';

import { auditMediaTransfers, type TransferAttempt } from './audit';

const MARKER = 'S0_SYNTHETIC_MEDIA_MARKER_7f3a';

describe('auditMediaTransfers', () => {
  it('lulus saat tidak ada percobaan transfer', () => {
    const result = auditMediaTransfers([], MARKER);

    expect(result).toEqual({
      status: 'pass',
      attempts: 0,
      markerAttempts: 0,
      detail: 'Tidak ada percobaan transfer media.'
    });
  });

  it('gagal saat percobaan membawa marker media', () => {
    const attempts: TransferAttempt[] = [
      {
        url: 'https://media-sink.invalid/s0-upload',
        method: 'POST',
        body: `synthetic-media=${MARKER}`
      }
    ];

    const result = auditMediaTransfers(attempts, MARKER);

    expect(result.status).toBe('fail');
    expect(result.attempts).toBe(1);
    expect(result.markerAttempts).toBe(1);
  });

  it('gagal saat ada percobaan transfer tanpa marker yang diharapkan', () => {
    const attempts: TransferAttempt[] = [
      { url: 'https://media-sink.invalid/ping', method: 'POST', body: 'no-marker' }
    ];

    const result = auditMediaTransfers(attempts, MARKER);

    expect(result.status).toBe('fail');
    expect(result.attempts).toBe(1);
    expect(result.markerAttempts).toBe(0);
  });

  it('menolak marker kosong', () => {
    expect(() => auditMediaTransfers([], '  ')).toThrow(/Marker audit tidak boleh kosong/);
  });
});
