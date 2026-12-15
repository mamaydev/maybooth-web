/**
 * Audit transfer media untuk harness privasi Sprint 0.
 *
 * Harness mencatat percobaan request sebelum transport diblokir. Modul ini
 * menilai catatan tersebut: demo lokal lulus hanya jika tidak ada percobaan
 * transfer sama sekali, dan percobaan yang membawa marker fixture menggagalkan
 * audit.
 */

export interface TransferAttempt {
  url: string;
  method: string;
  body: string | null;
}

export interface PrivacyAuditResult {
  status: 'pass' | 'fail';
  attempts: number;
  markerAttempts: number;
  detail: string;
}

export function auditMediaTransfers(
  attempts: readonly TransferAttempt[],
  marker: string
): PrivacyAuditResult {
  if (marker.trim() === '') {
    throw new Error('Marker audit tidak boleh kosong.');
  }

  const markerAttempts = attempts.filter((attempt) => attempt.body?.includes(marker)).length;

  if (attempts.length === 0) {
    return {
      status: 'pass',
      attempts: 0,
      markerAttempts: 0,
      detail: 'Tidak ada percobaan transfer media.'
    };
  }

  return {
    status: 'fail',
    attempts: attempts.length,
    markerAttempts,
    detail:
      markerAttempts > 0
        ? `${markerAttempts} percobaan membawa marker media sintetis.`
        : `${attempts.length} percobaan transfer terjadi tanpa marker yang diharapkan.`
  };
}
