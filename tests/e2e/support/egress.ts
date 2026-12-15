import type { BrowserContext } from '@playwright/test';

import type { TransferAttempt } from '../../../src/lib/privacy/audit';

export const APP_ORIGIN = 'http://127.0.0.1:4173';

/**
 * Memasang titik observasi sebelum transport diblokir.
 *
 * Request ke origin aplikasi diteruskan. Request ke origin lain dicatat lebih
 * dulu (termasuk body), lalu dihentikan dengan `blockedbyclient` sehingga data
 * sintetis tidak keluar dari lingkungan uji.
 */
export async function installEgressAudit(
  context: BrowserContext,
  marker: string
): Promise<TransferAttempt[]> {
  const attempts: TransferAttempt[] = [];

  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = request.url();

    let origin: string;
    try {
      origin = new URL(url).origin;
    } catch {
      origin = '';
    }

    if (origin === APP_ORIGIN) {
      await route.continue();
      return;
    }

    const body = request.postData();
    attempts.push({ url, method: request.method(), body });

    if (body?.includes(marker)) {
      // Marker sudah terlihat oleh harness sebelum transport dihentikan.
      await route.abort('blockedbyclient');
      return;
    }

    await route.abort('blockedbyclient');
  });

  return attempts;
}
