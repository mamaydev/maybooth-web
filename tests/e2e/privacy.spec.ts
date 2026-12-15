import { expect, test } from '@playwright/test';

import { auditMediaTransfers } from '../../src/lib/privacy/audit';
import { APP_ORIGIN, installEgressAudit } from './support/egress';

const MARKER = 'S0_SYNTHETIC_MEDIA_MARKER_7f3a';

test('kontrol negatif: demo render tidak mengirim media', async ({ page, context }) => {
  const attempts = await installEgressAudit(context, MARKER);

  await page.goto(APP_ORIGIN);
  await expect(page.getByTestId('strip-canvas')).toHaveAttribute(
    'data-privacy-marker',
    MARKER
  );

  await page.getByRole('button', { name: 'Tampilkan varian offset' }).click();
  await expect(page.getByTestId('render-status')).toContainText('s0-strip-offset');

  await page.waitForTimeout(300);

  expect(attempts).toEqual([]);
  expect(auditMediaTransfers(attempts, MARKER)).toMatchObject({
    status: 'pass',
    attempts: 0,
    markerAttempts: 0
  });
});

test('kontrol positif: percobaan transfer media terdeteksi lalu diblokir', async ({
  page,
  context
}) => {
  const attempts = await installEgressAudit(context, MARKER);
  const failures: string[] = [];

  page.on('requestfailed', (request) => {
    if (request.url() === 'https://media-sink.invalid/s0-upload') {
      failures.push(request.failure()?.errorText ?? '');
    }
  });

  await page.goto(APP_ORIGIN);
  expect(auditMediaTransfers(attempts, MARKER).status).toBe('pass');

  await page.evaluate(async ({ marker }) => {
    try {
      await fetch('https://media-sink.invalid/s0-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: `synthetic-media=${marker}`
      });
    } catch {
      // Transport dihentikan oleh harness; percobaan sudah tercatat.
    }
  }, { marker: MARKER });

  await expect.poll(() => attempts.length).toBe(1);
  expect(attempts[0]?.url).toBe('https://media-sink.invalid/s0-upload');
  expect(attempts[0]?.method).toBe('POST');
  expect(attempts[0]?.body).toContain(MARKER);

  await expect.poll(() => failures.length).toBe(1);
  expect(failures[0]).toMatch(/BLOCKED|blockedbyclient/i);

  const audit = auditMediaTransfers(attempts, MARKER);
  expect(audit.status).toBe('fail');
  expect(audit.attempts).toBe(1);
  expect(audit.markerAttempts).toBe(1);
});
