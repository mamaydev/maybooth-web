import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo
} from '@playwright/test';
import crypto from 'node:crypto';

import { APP_ORIGIN } from './support/egress';
import { clickAndCaptureDownload, parsePng } from './support/export';
import { MockRoomServer } from './support/room-mock';

test.describe.configure({ mode: 'serial' });

const POLICY_VERSION = '2026-12-16';

interface OpenPage {
  context: BrowserContext;
  page: Page;
}

async function openPage(
  browser: Browser,
  server: MockRoomServer
): Promise<OpenPage> {
  const context = await browser.newContext({
    baseURL: APP_ORIGIN,
    permissions: ['camera'],
    viewport: { width: 1280, height: 900 }
  });
  await server.install(context);
  const page = await context.newPage();
  return { context, page };
}

async function expectNoCriticalAxe(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter(
    (violation) => violation.impact === 'critical'
  );
  expect(critical, `${label}: ${JSON.stringify(critical, null, 2)}`).toEqual([]);
}

async function createRoomViaUi(
  page: Page,
  capacity: number,
  name: string
): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Room', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Buat room baru'
  );
  await expect(page).toHaveTitle('Maybooth — Room');
  await page.getByTestId(`room-capacity-${capacity}`).check();
  await page.locator('#room-display-name').fill(name);
  await page.getByTestId('room-submit').click();
  await expect(page.getByTestId('consent-dialog')).toBeVisible();
  await page.getByTestId('consent-accept').click();
  await expect(page.getByTestId('room-lobby')).toBeVisible();
}

async function joinRoomViaUi(
  page: Page,
  inviteUrl: string,
  name: string
): Promise<void> {
  await page.goto(inviteUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Gabung room'
  );
  await page.locator('#room-display-name').fill(name);
  await page.getByTestId('room-submit').click();
  await expect(page.getByTestId('consent-dialog')).toBeVisible();
  await page.getByTestId('consent-accept').click();
  await expect(page.getByTestId('room-lobby')).toBeVisible();
  expect(page.url()).not.toContain('#kode=');
}

async function activateRoomCamera(page: Page): Promise<void> {
  await page.getByTestId('room-camera-activate').click();
  await expect(page.getByTestId('room-camera-video')).toBeVisible({
    timeout: 10_000
  });
  await expect(page.getByText('Kamera siap.', { exact: true })).toBeVisible();
}

async function markReady(page: Page): Promise<void> {
  const ready = page.getByTestId('room-ready');
  await expect(ready).toHaveAttribute('aria-pressed', 'false');
  await ready.click();
  await expect(ready).toHaveAttribute('aria-pressed', 'true');
}

async function roomApi<T>(
  page: Page,
  method: string,
  path: string,
  token?: string,
  body?: unknown
): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ method, path, token, body }) => {
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      const response = await fetch(path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      let parsed: unknown;
      try {
        parsed = await response.json();
      } catch {
        parsed = null;
      }
      return { status: response.status, body: parsed as T };
    },
    { method, path, token, body }
  );
}

async function storedSession(
  page: Page,
  roomId: string
): Promise<{ token: string; memberId: string; role: string }> {
  return page.evaluate((id) => {
    const raw = sessionStorage.getItem(`maybooth.room.${id}`);
    if (!raw) {
      throw new Error('sesi room tidak ditemukan di sessionStorage');
    }
    return JSON.parse(raw) as {
      token: string;
      memberId: string;
      role: string;
    };
  }, roomId);
}

async function downloadResult(
  page: Page,
  testInfo: TestInfo,
  fileName: string
): Promise<{ buffer: Buffer; suggested: string }> {
  const download = await clickAndCaptureDownload(
    page,
    'room-download',
    testInfo.outputPath(fileName)
  );
  expect(download.failure).toBeNull();
  return { buffer: download.buffer, suggested: download.suggestedFilename };
}

function sha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

for (const capacity of [2, 3, 4] as const) {
  test(`alur room ${capacity} peserta: persetujuan, pengaturan, hitung mundur, unggah, PNG HD identik`, async ({
    browser
  }, testInfo) => {
    const server = new MockRoomServer();
    const opened: OpenPage[] = [];
    try {
      const host = await openPage(browser, server);
      opened.push(host);
      await host.page.goto('/');
      await expect(host.page.getByRole('heading', { level: 1 })).toHaveText(
        'Pilih mode'
      );
      await host.page.getByRole('button', { name: 'Room', exact: true }).click();
      await expect(host.page.getByRole('heading', { level: 1 })).toHaveText(
        'Buat room baru'
      );

      // Batal persetujuan tidak memanggil API pembuatan room dan tidak masuk room.
      await host.page.getByTestId(`room-capacity-${capacity}`).check();
      await host.page.locator('#room-display-name').fill('Tama');
      await host.page.getByTestId('room-submit').click();
      const consent = host.page.getByTestId('consent-dialog');
      await expect(consent).toBeVisible();
      await expect(consent).toContainText(
        'Foto dikirim lewat koneksi HTTPS ke server Maybooth.'
      );
      await expect(consent).toContainText(
        'Foto dihapus otomatis 15 menit setelah sesi selesai atau room ditutup.'
      );
      await expectNoCriticalAxe(host.page, 'dialog persetujuan');
      await host.page.getByTestId('consent-cancel').click();
      await expect(consent).toBeHidden();
      expect(
        server.calls.filter(
          (call) => call.method === 'POST' && call.path === '/api/v1/rooms'
        )
      ).toHaveLength(0);

      await host.page.getByTestId('room-submit').click();
      await expect(consent).toBeVisible();
      await host.page.getByTestId('consent-accept').click();
      await expect(host.page.getByTestId('room-lobby')).toBeVisible();
      await expect(host.page.getByTestId('room-participant-count')).toHaveText(
        `1 dari ${capacity} peserta`
      );
      const roomId = new URL(host.page.url()).pathname.split('/').pop() ?? '';
      expect(roomId).not.toBe('');
      const code = (
        (await host.page.getByTestId('room-code').textContent()) ?? ''
      ).trim();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
      const inviteUrl = `${APP_ORIGIN}/room/${roomId}#kode=${code}`;

      await expect(host.page.getByTestId('room-settings-panel')).toBeVisible();
      await expect(host.page.getByTestId('room-start')).toBeDisabled();
      await expect(host.page.getByTestId('room-code-panel')).toBeVisible();
      await expectNoCriticalAxe(host.page, 'lobi pembuat');
      await expect(host.page.locator('body')).not.toContainText(
        /semua diproses di perangkat/i
      );

      const participants: OpenPage[] = [];
      for (let index = 1; index < capacity; index += 1) {
        const participant = await openPage(browser, server);
        opened.push(participant);
        participants.push(participant);
        await joinRoomViaUi(participant.page, inviteUrl, `Peserta ${index}`);
        await expect(
          participant.page.getByTestId('room-participant-count')
        ).toHaveText(`${index + 1} dari ${capacity} peserta`);
        await expect(
          participant.page.getByTestId('room-settings-panel')
        ).toHaveCount(0);
        await expect(
          participant.page.getByTestId('room-settings-summary')
        ).toBeVisible();
        await expect(
          participant.page.getByTestId('room-close')
        ).toHaveCount(0);
      }

      // Peserta tidak boleh mengubah pengaturan atau memulai room.
      const participantSession = await storedSession(
        participants[0]!.page,
        roomId
      );
      expect(participantSession.role).toBe('participant');
      const forbiddenSettings = await roomApi<{
        error: { code: string };
      }>(
        participants[0]!.page,
        'PATCH',
        `/api/v1/rooms/${roomId}/settings`,
        participantSession.token,
        { countdown_seconds: 10 }
      );
      expect(forbiddenSettings.status).toBe(403);
      expect(forbiddenSettings.body.error.code).toBe('forbidden');
      const forbiddenStart = await roomApi<{ error: { code: string } }>(
        participants[0]!.page,
        'POST',
        `/api/v1/rooms/${roomId}/start`,
        participantSession.token
      );
      expect(forbiddenStart.status).toBe(403);
      expect(forbiddenStart.body.error.code).toBe('forbidden');
      const roomState = server.getRoom(roomId);
      expect(roomState?.state).toBe('waiting');
      expect(roomState?.settings.countdown_seconds).toBe(5);

      // Pembuat mengubah desain, kertas, filter, dan hitung mundur; peserta
      // menerima event pengaturan dan ringkasannya ikut berubah.
      await host.page.getByTestId('room-design-film-perak').click();
      await expect(host.page.getByTestId('room-design-film-perak')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      await expect(
        participants[0]!.page.getByTestId('room-summary-design')
      ).toHaveText('Film Perak');
      await host.page.getByTestId('room-paper-kertas-krem').click();
      await expect(
        participants[0]!.page.getByTestId('room-summary-paper')
      ).toHaveText('Kertas Krem');
      await host.page.getByTestId('room-filter-hangat').click();
      await expect(
        participants[0]!.page.getByTestId('room-summary-filter')
      ).toHaveText('Hangat');
      await host.page.getByTestId('room-countdown-3').click();
      await expect(
        participants[0]!.page.getByTestId('room-summary-countdown')
      ).toHaveText('3 detik');

      for (const openedPage of [host, ...participants]) {
        await activateRoomCamera(openedPage.page);
      }

      // Semua harus siap sebelum tombol mulai aktif.
      await expect(host.page.getByTestId('room-start')).toBeDisabled();
      for (const openedPage of [host, ...participants]) {
        await markReady(openedPage.page);
      }
      await expect(host.page.getByTestId('room-start')).toBeEnabled();
      await expectNoCriticalAxe(host.page, 'lobi siap');

      // Mulai room: semua konteks masuk fase capturing dan hitung mundur.
      await host.page.getByTestId('room-start').click();
      for (const openedPage of [host, ...participants]) {
        await expect(openedPage.page.getByTestId('room-capture')).toBeVisible();
      }
      await expect(host.page.getByTestId('room-countdown')).toBeVisible();
      await expect(participants[0]!.page.getByTestId('room-countdown')).toBeVisible();
      await expectNoCriticalAxe(host.page, 'layar ambil foto');

      // Hitung mundur 3 detik selesai -> foto diambil & diunggah otomatis.
      const resultPages = [host, ...participants];
      for (const openedPage of resultPages) {
        await expect(openedPage.page.getByTestId('room-result')).toBeVisible({
          timeout: 30_000
        });
        const preview = openedPage.page.getByTestId('room-result-preview');
        await expect(preview).toBeVisible({ timeout: 20_000 });
        await expect
          .poll(
            async () =>
              preview.evaluate((element) => {
                const image = element as HTMLImageElement;
                return [image.naturalWidth, image.naturalHeight];
              }),
            { timeout: 20_000 }
          )
          .toEqual([900, 2700]);
        await expect(
          openedPage.page.getByTestId('room-result-meta')
        ).toContainText(`PNG 900 × 2700`);
      }
      await expectNoCriticalAxe(host.page, 'layar hasil');
      await expect(host.page.locator('body')).not.toContainText(
        /semua diproses di perangkat/i
      );

      // Unduh PNG HD dari setiap peserta dan pastikan identik.
      const downloads = [];
      for (const [index, openedPage] of resultPages.entries()) {
        const download = await downloadResult(
          openedPage.page,
          testInfo,
          `room-cap${capacity}-p${index}.png`
        );
        const png = parsePng(download.buffer);
        expect(png.signature).toBe(true);
        expect(png.width).toBe(900);
        expect(png.height).toBe(2700);
        expect(download.suggested).toBe(`maybooth-strip-${capacity}.png`);
        downloads.push(download.buffer);
      }
      const firstHash = sha256(downloads[0]!);
      for (const buffer of downloads.slice(1)) {
        expect(sha256(buffer)).toBe(firstHash);
      }

      // Token hanya di sessionStorage, tidak di localStorage, URL, atau WS.
      for (const openedPage of resultPages) {
        const session = await storedSession(openedPage.page, roomId);
        expect(session.token.length).toBeGreaterThanOrEqual(32);
        expect(openedPage.page.url()).not.toContain(session.token);
        const storage = await openedPage.page.evaluate(() => ({
          local: Object.entries(localStorage),
          session: Object.entries(sessionStorage)
        }));
        expect(JSON.stringify(storage.local)).not.toContain(session.token);
        expect(JSON.stringify(storage.session)).toContain(session.token);
      }
      expect(server.wsUrls.length).toBeGreaterThanOrEqual(capacity);
      for (const wsUrl of server.wsUrls) {
        expect(wsUrl).toContain(`/api/v1/rooms/${roomId}/events?ticket=`);
        const ticket = new URL(wsUrl).searchParams.get('ticket') ?? '';
        expect(ticket.length).toBeGreaterThan(10);
        expect(ticket).not.toMatch(/mock-token/);
      }
      const frameUploads = server.calls.filter(
        (call) =>
          call.method === 'POST' &&
          call.path === `/api/v1/rooms/${roomId}/frames`
      );
      expect(frameUploads).toHaveLength(capacity);
      for (const call of frameUploads) {
        expect(call.origin).toBe(APP_ORIGIN);
        expect(call.authorization).toMatch(/^Bearer /);
        expect(call.idempotencyKey).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
      }
      for (const call of server.calls) {
        expect(call.origin).toBe(APP_ORIGIN);
        for (const openedPage of resultPages) {
          const session = await storedSession(openedPage.page, roomId);
          expect(call.url).not.toContain(session.token);
        }
      }

      // Retensi berakhir: room menjadi expired dan klien menampilkan pesan retensi.
      if (capacity === 2) {
        server.expireRoom(roomId, 'retention_elapsed');
        for (const openedPage of resultPages) {
          await expect(openedPage.page.getByTestId('room-terminal')).toBeVisible();
          await expect(
            openedPage.page.getByTestId('room-terminal-message')
          ).toContainText('Masa simpan foto room sudah berakhir.');
          await expect(
            openedPage.page.getByTestId('room-terminal-code')
          ).toHaveText('Kode: room_expired');
        }
      }
    } finally {
      for (const openedPage of opened) {
        await openedPage.context.close().catch(() => undefined);
      }
      server.dispose();
    }
  });
}

test('AC-33: join penuh, sudah mulai, kedaluwarsa, dan kode salah menghasilkan pesan serta kode berbeda', async ({
  browser
}) => {
  const server = new MockRoomServer();
  const opened: OpenPage[] = [];
  try {
    const host = await openPage(browser, server);
    opened.push(host);

    async function createViaUi(capacity: number): Promise<{
      roomId: string;
      code: string;
    }> {
      await createRoomViaUi(
        host.page,
        capacity,
        `Host ${Math.floor(Math.random() * 1000)}`
      );
      const roomId = new URL(host.page.url()).pathname.split('/').pop() ?? '';
      const code = (
        (await host.page.getByTestId('room-code').textContent()) ?? ''
      ).trim();
      await host.page.goto('/');
      return { roomId, code };
    }

    async function attemptJoin(
      inviteUrl: string,
      name: string
    ): Promise<{ message: string; code: string }> {
      const participant = await openPage(browser, server);
      opened.push(participant);
      await participant.page.goto(inviteUrl);
      await participant.page.locator('#room-display-name').fill(name);
      await participant.page.getByTestId('room-submit').click();
      await expect(participant.page.getByTestId('consent-dialog')).toBeVisible();
      await participant.page.getByTestId('consent-accept').click();
      const errorBox = participant.page.getByTestId('room-entry-error');
      await expect(errorBox).toBeVisible();
      const message = ((await errorBox.locator('p').first().textContent()) ?? '').trim();
      const code = (
        (await participant.page.getByTestId('room-entry-error-code').textContent()) ??
        ''
      ).trim();
      await participant.page.screenshot({
        path: test.info().outputPath(
          `join-error-${code.replace(/[^a-z_]/gi, '')}.png`
        )
      });
      return { message, code };
    }

    // 1. Kode salah.
    const invalid = await createViaUi(2);
    const wrongCode = invalid.code === 'ZZZZ2345' ? 'YYYY2345' : 'ZZZZ2345';
    const invalidResult = await attemptJoin(
      `${APP_ORIGIN}/room/${invalid.roomId}#kode=${wrongCode}`,
      'Peserta Salah'
    );

    // 2. Room kedaluwarsa.
    const expired = await createViaUi(2);
    server.expireRoom(expired.roomId);
    const expiredResult = await attemptJoin(
      `${APP_ORIGIN}/room/${expired.roomId}#kode=${expired.code}`,
      'Peserta Telat'
    );

    // 3. Room sudah mulai.
    const started = await createViaUi(2);
    const hostSession = await storedSession(host.page, started.roomId);
    const joined = await roomApi<{
      token: string;
      member: { id: string };
    }>(host.page, 'POST', `/api/v1/rooms/${started.roomId}/join`, undefined, {
      code: started.code,
      display_name: 'Budi',
      consent: { accepted: true, policy_version: POLICY_VERSION }
    });
    expect(joined.status).toBe(201);
    await roomApi(
      host.page,
      'POST',
      `/api/v1/rooms/${started.roomId}/ready`,
      hostSession.token,
      { ready: true }
    );
    await roomApi(
      host.page,
      'POST',
      `/api/v1/rooms/${started.roomId}/ready`,
      joined.body.token,
      { ready: true }
    );
    const startResponse = await roomApi(
      host.page,
      'POST',
      `/api/v1/rooms/${started.roomId}/start`,
      hostSession.token
    );
    expect(startResponse.status).toBe(200);
    const startedResult = await attemptJoin(
      `${APP_ORIGIN}/room/${started.roomId}#kode=${started.code}`,
      'Peserta Terlambat'
    );

    // 4. Room penuh.
    const full = await createViaUi(2);
    const firstJoin = await roomApi<{ token: string }>(
      host.page,
      'POST',
      `/api/v1/rooms/${full.roomId}/join`,
      undefined,
      {
        code: full.code,
        display_name: 'Budi',
        consent: { accepted: true, policy_version: POLICY_VERSION }
      }
    );
    expect(firstJoin.status).toBe(201);
    const fullResult = await attemptJoin(
      `${APP_ORIGIN}/room/${full.roomId}#kode=${full.code}`,
      'Peserta Ketiga'
    );

    const results = {
      invalid_join_code: invalidResult,
      room_expired: expiredResult,
      room_already_started: startedResult,
      room_full: fullResult
    };
    expect(invalidResult.message).toContain('Kode undangan salah');
    expect(invalidResult.code).toBe('Kode: invalid_join_code');
    expect(expiredResult.message).toContain('Room sudah kedaluwarsa');
    expect(expiredResult.code).toBe('Kode: room_expired');
    expect(startedResult.message).toContain('Room sudah dimulai');
    expect(startedResult.code).toBe('Kode: room_already_started');
    expect(fullResult.message).toContain('Room sudah penuh');
    expect(fullResult.code).toBe('Kode: room_full');
    expect(new Set(Object.values(results).map((entry) => entry.message)).size).toBe(
      4
    );
    expect(new Set(Object.values(results).map((entry) => entry.code)).size).toBe(4);
  } finally {
    for (const openedPage of opened) {
      await openedPage.context.close().catch(() => undefined);
    }
    server.dispose();
  }
});

test('persetujuan ulang saat versi kebijakan berubah', async ({ browser }) => {
  const server = new MockRoomServer();
  const opened: OpenPage[] = [];
  try {
    const host = await openPage(browser, server);
    const participant = await openPage(browser, server);
    opened.push(host, participant);
    await createRoomViaUi(host.page, 2, 'Tama');
    const roomId = new URL(host.page.url()).pathname.split('/').pop() ?? '';
    const code = (
      (await host.page.getByTestId('room-code').textContent()) ?? ''
    ).trim();
    await joinRoomViaUi(
      participant.page,
      `${APP_ORIGIN}/room/${roomId}#kode=${code}`,
      'Budi'
    );
    const participantMember = server.memberByRole(roomId, 'participant');
    expect(participantMember).toBeDefined();

    server.expireConsent(roomId, participantMember!.id);
    const dialog = participant.page.getByTestId('consent-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading')).toHaveText(
      'Persetujuan diperbarui'
    );
    await participant.page.getByTestId('consent-cancel').click();
    await expect(dialog).toBeHidden();
    await expect(participant.page.getByTestId('room-renew-open')).toBeVisible();

    await participant.page.getByTestId('room-renew-open').click();
    await expect(dialog).toBeVisible();
    await participant.page.getByTestId('consent-accept').click();
    await expect(dialog).toBeHidden();
    expect(server.memberByRole(roomId, 'participant')?.consent_current).toBe(
      true
    );
    expect(
      server.calls.some(
        (call) =>
          call.method === 'POST' &&
          call.path === `/api/v1/rooms/${roomId}/consent` &&
          call.status === 200
      )
    ).toBe(true);
  } finally {
    for (const openedPage of opened) {
      await openedPage.context.close().catch(() => undefined);
    }
    server.dispose();
  }
});

test('pembuat menutup room: konfirmasi Esc, terminal untuk semua, kembali ke mode', async ({
  browser
}) => {
  const server = new MockRoomServer();
  const opened: OpenPage[] = [];
  try {
    const host = await openPage(browser, server);
    const participant = await openPage(browser, server);
    opened.push(host, participant);
    await createRoomViaUi(host.page, 2, 'Tama');
    const roomId = new URL(host.page.url()).pathname.split('/').pop() ?? '';
    const code = (
      (await host.page.getByTestId('room-code').textContent()) ?? ''
    ).trim();
    await joinRoomViaUi(
      participant.page,
      `${APP_ORIGIN}/room/${roomId}#kode=${code}`,
      'Budi'
    );

    await host.page.getByTestId('room-close').click();
    const confirm = host.page.getByTestId('room-confirm-dialog');
    await expect(confirm).toBeVisible();
    await expectNoCriticalAxe(host.page, 'dialog tutup room');
    await host.page.keyboard.press('Escape');
    await expect(confirm).toBeHidden();
    await expect(host.page.getByTestId('room-lobby')).toBeVisible();

    await host.page.getByTestId('room-close').click();
    await expect(confirm).toBeVisible();
    await host.page.getByTestId('room-confirm-accept').click();
    for (const page of [host.page, participant.page]) {
      await expect(page.getByTestId('room-terminal')).toBeVisible();
      await expect(page.getByTestId('room-terminal-message')).toHaveText(
        'Room ditutup oleh pembuat.'
      );
      await expect(page.getByTestId('room-terminal-code')).toHaveText(
        'Kode: room_closed'
      );
    }
    await participant.page.getByTestId('room-terminal-back').click();
    await expect(
      participant.page.getByRole('heading', { level: 1 })
    ).toHaveText('Pilih mode');
  } finally {
    for (const openedPage of opened) {
      await openedPage.context.close().catch(() => undefined);
    }
    server.dispose();
  }
});

test('reconnect WebSocket dan reload tab mempertahankan sesi tanpa anggota ganda', async ({
  browser
}) => {
  const server = new MockRoomServer();
  const opened: OpenPage[] = [];
  try {
    const host = await openPage(browser, server);
    const participant = await openPage(browser, server);
    opened.push(host, participant);
    await createRoomViaUi(host.page, 2, 'Tama');
    const roomId = new URL(host.page.url()).pathname.split('/').pop() ?? '';
    const code = (
      (await host.page.getByTestId('room-code').textContent()) ?? ''
    ).trim();
    const inviteUrl = `${APP_ORIGIN}/room/${roomId}#kode=${code}`;
    await joinRoomViaUi(participant.page, inviteUrl, 'Budi');
    await expect(host.page.getByTestId('room-participant-count')).toHaveText(
      '2 dari 2 peserta'
    );
    await expect
      .poll(async () =>
        host.page
          .getByTestId('room-connection-status')
          .getAttribute('data-status')
      )
      .toBe('online');
    const initialSockets = server.wsUrls.length;
    expect(initialSockets).toBeGreaterThanOrEqual(2);

    server.dropSockets(roomId);
    await expect
      .poll(async () => server.wsUrls.length, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(initialSockets + 2);
    for (const page of [host.page, participant.page]) {
      await expect
        .poll(async () =>
          page.getByTestId('room-connection-status').getAttribute('data-status')
        )
        .toBe('online');
    }
    await expect(host.page.locator('[data-testid^="participant-member"]')).toHaveCount(2);

    // Reload tab peserta memakai token sessionStorage yang sama (resume).
    await participant.page.reload();
    await expect(participant.page.getByTestId('room-lobby')).toBeVisible();
    await expect(host.page.getByTestId('room-participant-count')).toHaveText(
      '2 dari 2 peserta'
    );
    expect(server.getRoom(roomId)?.members).toHaveLength(2);
    const session = await storedSession(participant.page, roomId);
    expect(
      server.calls.some(
        (call) =>
          call.method === 'GET' &&
          call.path === `/api/v1/rooms/${roomId}` &&
          call.authorization === `Bearer ${session.token}`
      )
    ).toBe(true);
  } finally {
    for (const openedPage of opened) {
      await openedPage.context.close().catch(() => undefined);
    }
    server.dispose();
  }
});

test('kirim ulang unggahan memakai Idempotency-Key yang sama setelah galat sementara', async ({
  browser
}) => {
  let failMemberId = '';
  const server = new MockRoomServer({
    failNextUpload: ({ memberId }) => {
      if (memberId === failMemberId) {
        failMemberId = '';
        return 'unavailable';
      }
      return 'none';
    }
  });
  const opened: OpenPage[] = [];
  try {
    const host = await openPage(browser, server);
    const participant = await openPage(browser, server);
    opened.push(host, participant);
    await createRoomViaUi(host.page, 2, 'Tama');
    const roomId = new URL(host.page.url()).pathname.split('/').pop() ?? '';
    const code = (
      (await host.page.getByTestId('room-code').textContent()) ?? ''
    ).trim();
    await joinRoomViaUi(
      participant.page,
      `${APP_ORIGIN}/room/${roomId}#kode=${code}`,
      'Budi'
    );
    const participantId = server.memberByRole(roomId, 'participant')!.id;
    await host.page.getByTestId('room-countdown-3').click();
    await expect(
      participant.page.getByTestId('room-summary-countdown')
    ).toHaveText('3 detik');
    await activateRoomCamera(host.page);
    await activateRoomCamera(participant.page);
    await markReady(host.page);
    await markReady(participant.page);
    await host.page.getByTestId('room-start').click();
    await expect(participant.page.getByTestId('room-capture')).toBeVisible();
    failMemberId = participantId;

    await expect(
      participant.page.getByTestId('room-upload-retry')
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      participant.page.getByTestId('room-capture-error-code')
    ).toContainText('media_unavailable');
    await participant.page.getByTestId('room-upload-retry').click();
    await expect(host.page.getByTestId('room-result')).toBeVisible({
      timeout: 30_000
    });
    await expect(participant.page.getByTestId('room-result')).toBeVisible({
      timeout: 30_000
    });
    const attempts = server.uploadKeys.filter(
      (entry) => entry.memberId === participantId
    );
    expect(attempts.length).toBeGreaterThanOrEqual(2);
    expect(attempts[0]?.status).toBe(503);
    expect(attempts[1]?.status).toBe(201);
    expect(attempts[1]?.key).toBe(attempts[0]?.key);
    expect(attempts[0]?.key).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  } finally {
    for (const openedPage of opened) {
      await openedPage.context.close().catch(() => undefined);
    }
    server.dispose();
  }
});
