import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type WebSocketRoute
} from '@playwright/test';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { APP_ORIGIN } from './support/egress';
import { parsePng } from './support/export';

/**
 * Bukti live S6 terhadap API Go + PostgreSQL sementara lewat proxy Vite.
 *
 * Berkas ini hanya berjalan bila `S6_LIVE=1`; CI biasa melewatinya (skip)
 * sehingga tidak membutuhkan backend. Jalankan dengan:
 *   S6_LIVE=1 S6_EVIDENCE_DIR=../.s6-evidence/live \
 *   npx playwright test tests/e2e/room-live.spec.ts --workers=1
 */

const LIVE = process.env.S6_LIVE === '1';
const API_BASE = process.env.S6_API_BASE ?? 'http://127.0.0.1:8080';
const EVIDENCE_DIR = process.env.S6_EVIDENCE_DIR
  ? path.resolve(process.env.S6_EVIDENCE_DIR)
  : path.resolve('..', '.s6-evidence', 'live');
const POLICY_VERSION = '2026-12-16';
const FIXTURE_DIR = path.resolve('tests/e2e/fixtures');

interface SessionSeed {
  token: string;
  memberId: string;
  role: 'host' | 'participant';
}

interface RoomMemberDto {
  id: string;
  display_name: string;
  role: 'host' | 'participant';
  ready: boolean;
  connected: boolean;
  consent_current: boolean;
}

interface RoomSnapshotDto {
  schema_version: number;
  room: {
    id: string;
    state: string;
    capacity: number;
    invite_code?: string;
    invite_path?: string;
    policy_version: string;
    settings: {
      design_id: string;
      paper_id: string;
      filter_id: string;
      background_id: string | null;
      countdown_seconds: number;
    };
    created_at: string;
    expires_at: string;
    start_at: string | null;
    capture_at: string | null;
    capture_deadline: string | null;
    result_ready_at: string | null;
    media_delete_at: string | null;
    closed_at: string | null;
    close_reason: string | null;
    seq: number;
    server_time_ms: number;
  };
  members: RoomMemberDto[];
  frames: Array<{
    id: string;
    participant_id: string;
    content_type: string;
    width: number;
    height: number;
    size_bytes: number;
    uploaded_at: string;
  }>;
}

interface CreateRoomDto {
  snapshot: RoomSnapshotDto;
  member: RoomMemberDto;
  token: string;
  invite: { path: string; code: string };
}

interface JoinRoomDto {
  snapshot: RoomSnapshotDto;
  member: RoomMemberDto;
  token: string;
}

interface FrameUploadDto {
  frame: {
    id: string;
    participant_id: string;
    content_type: string;
    width: number;
    height: number;
    size_bytes: number;
    uploaded_at: string;
  };
  room_state: string;
  result_ready_at: string | null;
  media_delete_at: string | null;
  seq: number;
  server_time_ms: number;
}

interface ApiResult<T> {
  status: number;
  body: T | null;
  raw: string;
  headers: Headers;
}

interface SyncSample {
  id: string;
  server_time_ms: number;
  client_send_ms: number;
  client_receive_ms: number;
  offset_ms: number;
  round_trip_ms: number;
}

interface PageInstrumentation {
  syncSamples: SyncSample[];
  medianOffsetMs: number | null;
  countdownZeroAtMs: number | null;
  countdownSeen: number[];
}

interface DelayLog {
  httpDelaysMs: number[];
  wsDelaysMs: number[];
}

interface NetworkProfile {
  baseLatencyMs: number;
  jitterMs: number;
  loss: number;
}

const LATENCY_PROFILE: NetworkProfile = {
  baseLatencyMs: 100,
  jitterMs: 40,
  loss: 0
};

const instrumented = new WeakSet<Page>();

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function writeEvidenceJson(name: string, value: unknown): void {
  ensureDir(EVIDENCE_DIR);
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, name),
    `${JSON.stringify(value, null, 2)}\n`,
    'utf8'
  );
}

function sha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiCall<T>(
  base: string,
  method: string,
  apiPath: string,
  options: {
    token?: string;
    body?: unknown;
    binary?: Buffer;
    contentType?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let body: BodyInit | undefined;
  if (options.binary) {
    body = new Uint8Array(options.binary);
    if (options.contentType) {
      headers['Content-Type'] = options.contentType;
    }
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  const response = await fetch(`${base}${apiPath}`, {
    method,
    headers,
    body
  });
  const rawBuffer = Buffer.from(await response.arrayBuffer());
  const raw = rawBuffer.toString('utf8');
  let parsed: T | null;
  try {
    parsed = JSON.parse(raw) as T;
  } catch {
    parsed = null;
  }
  return { status: response.status, body: parsed, raw, headers: response.headers };
}

async function instrumentPage(page: Page): Promise<void> {
  if (instrumented.has(page)) {
    return;
  }
  instrumented.add(page);
  await page.addInitScript(() => {
    interface Sample {
      id: string;
      server_time_ms: number;
      client_send_ms: number;
      client_receive_ms: number;
      offset_ms: number;
      round_trip_ms: number;
    }
    const state: {
      syncSamples: Sample[];
      medianOffsetMs: number | null;
      countdownZeroAtMs: number | null;
      countdownSeen: number[];
    } = {
      syncSamples: [],
      medianOffsetMs: null,
      countdownZeroAtMs: null,
      countdownSeen: []
    };
    (window as unknown as { __s6: typeof state }).__s6 = state;
    const pending = new Map<string, number>();
    const NativeWS = window.WebSocket;
    const originalSend = NativeWS.prototype.send;
    NativeWS.prototype.send = function (this: WebSocket, ...args: unknown[]) {
      const data = args[0];
      try {
        if (typeof data === 'string') {
          const parsed = JSON.parse(data) as { type?: string; id?: string };
          if (parsed.type === 'time_sync' && typeof parsed.id === 'string') {
            pending.set(parsed.id, performance.timeOrigin + performance.now());
          }
        }
      } catch {
        // Bukan JSON.
      }
      return (
        originalSend as unknown as (this: WebSocket, ...rest: unknown[]) => void
      ).apply(this, args);
    } as typeof NativeWS.prototype.send;
    function WrappedWebSocket(
      this: unknown,
      url: string | URL,
      protocols?: string | string[]
    ): WebSocket {
      const socket =
        protocols === undefined
          ? new NativeWS(url)
          : new NativeWS(url, protocols);
      socket.addEventListener('message', (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as {
            type?: string;
            id?: string;
            server_time_ms?: number;
          };
          if (
            parsed.type === 'time_sync' &&
            typeof parsed.id === 'string' &&
            typeof parsed.server_time_ms === 'number'
          ) {
            const sent = pending.get(parsed.id);
            const received = performance.timeOrigin + performance.now();
            pending.delete(parsed.id);
            if (sent !== undefined) {
              const sample: Sample = {
                id: parsed.id,
                server_time_ms: parsed.server_time_ms,
                client_send_ms: sent,
                client_receive_ms: received,
                offset_ms:
                  parsed.server_time_ms - (sent + received) / 2,
                round_trip_ms: received - sent
              };
              state.syncSamples.push(sample);
              const last = state.syncSamples
                .slice(-3)
                .map((entry) => entry.offset_ms)
                .sort((left, right) => left - right);
              state.medianOffsetMs = last.length === 3 ? (last[1] ?? null) : null;
            }
          }
        } catch {
          // Bukan pesan JSON.
        }
      });
      return socket;
    }
    WrappedWebSocket.prototype = NativeWS.prototype;
    Object.setPrototypeOf(WrappedWebSocket, NativeWS);
    Object.defineProperty(window, 'WebSocket', {
      value: WrappedWebSocket,
      configurable: true,
      writable: true
    });
    const timer = setInterval(() => {
      const element = document.querySelector(
        '[data-testid="room-countdown"]'
      );
      if (!element) {
        return;
      }
      const raw = element.getAttribute('data-countdown');
      if (raw === null) {
        return;
      }
      const value = Number(raw);
      if (state.countdownSeen[state.countdownSeen.length - 1] !== value) {
        state.countdownSeen.push(value);
      }
      if (value === 0 && state.countdownZeroAtMs === null) {
        state.countdownZeroAtMs = performance.timeOrigin + performance.now();
      }
    }, 5);
    window.addEventListener('pagehide', () => clearInterval(timer));
  });
}

async function readInstrumentation(page: Page): Promise<PageInstrumentation> {
  return page.evaluate(() => {
    const state = (
      window as unknown as {
        __s6?: PageInstrumentation;
      }
    ).__s6;
    if (!state) {
      return {
        syncSamples: [],
        medianOffsetMs: null,
        countdownZeroAtMs: null,
        countdownSeen: []
      };
    }
    return {
      syncSamples: state.syncSamples,
      medianOffsetMs: state.medianOffsetMs,
      countdownZeroAtMs: state.countdownZeroAtMs,
      countdownSeen: state.countdownSeen
    };
  });
}

async function seedSession(
  context: BrowserContext,
  roomId: string,
  session: SessionSeed
): Promise<void> {
  await context.addInitScript(
    ({ roomId: id, session: seed }) => {
      try {
        if (location.origin === 'http://127.0.0.1:4173') {
          sessionStorage.setItem(`maybooth.room.${id}`, JSON.stringify(seed));
        }
      } catch {
        // Abaikan bila storage diblokir.
      }
    },
    { roomId, session }
  );
}

function jitterDelay(profile: NetworkProfile): number {
  const delta = (Math.random() * 2 - 1) * profile.jitterMs;
  return Math.round((profile.baseLatencyMs + delta) * 10) / 10;
}

async function installNetworkProfile(
  context: BrowserContext,
  profile: NetworkProfile,
  log: DelayLog
): Promise<void> {
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === APP_ORIGIN) {
      const delay = jitterDelay(profile);
      log.httpDelaysMs.push(delay);
      await sleep(delay);
    }
    await route.continue();
  });
  await context.routeWebSocket(
    /\/api\/v1\/rooms\/[^/]+\/events\?ticket=/,
    (ws) => {
      const server = ws.connectToServer();
      let toServer: Promise<void> = Promise.resolve();
      let toClient: Promise<void> = Promise.resolve();
      ws.onMessage((message) => {
        const delay = jitterDelay(profile);
        log.wsDelaysMs.push(delay);
        toServer = toServer.then(async () => {
          await sleep(delay);
          server.send(message);
        });
      });
      server.onMessage((message) => {
        const delay = jitterDelay(profile);
        log.wsDelaysMs.push(delay);
        toClient = toClient.then(async () => {
          await sleep(delay);
          ws.send(message);
        });
      });
    }
  );
}

interface NetworkInterruption {
  /** Memutus total HTTP API dan WebSocket room, lalu memulihkannya. */
  setOffline: (offline: boolean) => void;
}

interface OpenSocketPair {
  route: WebSocketRoute;
  server: WebSocketRoute;
}

async function installNetworkInterruption(
  context: BrowserContext
): Promise<NetworkInterruption> {
  let offline = false;
  const sockets = new Set<OpenSocketPair>();
  await context.route('**/api/**', async (route) => {
    if (offline) {
      await route.abort('internetdisconnected');
      return;
    }
    await route.continue();
  });
  await context.routeWebSocket(
    /\/api\/v1\/rooms\/[^/]+\/events\?ticket=/,
    (route) => {
      if (offline) {
        void route.close({ code: 1011, reason: 'synthetic_offline' });
        return;
      }
      const server = route.connectToServer();
      const pair: OpenSocketPair = { route, server };
      sockets.add(pair);
      route.onMessage((message) => server.send(message));
      server.onMessage((message) => route.send(message));
      route.onClose(() => {
        sockets.delete(pair);
        void server.close({ code: 1012, reason: 'synthetic_offline' });
      });
    }
  );
  return {
    setOffline(next: boolean): void {
      offline = next;
      if (!next) {
        return;
      }
      for (const pair of [...sockets]) {
        sockets.delete(pair);
        void pair.route.close({ code: 1012, reason: 'synthetic_offline' });
        void pair.server.close({ code: 1012, reason: 'synthetic_offline' });
      }
    }
  };
}

interface LivePage {
  context: BrowserContext;
  page: Page;
  requests: Array<{
    url: string;
    method: string;
    hasAuth: boolean;
    idempotencyKey: string | null;
  }>;
  wsUrls: string[];
  interruption?: NetworkInterruption;
}

async function openLivePage(
  browser: Browser,
  options: {
    latency?: { profile: NetworkProfile; log: DelayLog };
    interrupt?: boolean;
    seed?: { roomId: string; session: SessionSeed };
    path?: string;
  } = {}
): Promise<LivePage> {
  const context = await browser.newContext({
    baseURL: APP_ORIGIN,
    permissions: ['camera'],
    viewport: { width: 1280, height: 900 }
  });
  if (options.latency) {
    await installNetworkProfile(
      context,
      options.latency.profile,
      options.latency.log
    );
  }
  const interruption = options.interrupt
    ? await installNetworkInterruption(context)
    : undefined;
  const requests: LivePage['requests'] = [];
  const wsUrls: string[] = [];
  context.on('request', (request) => {
    const headers = request.headers();
    requests.push({
      url: request.url(),
      method: request.method(),
      hasAuth: Boolean(headers.authorization),
      idempotencyKey: headers['idempotency-key'] ?? null
    });
  });
  const page = await context.newPage();
  page.on('websocket', (socket) => {
    wsUrls.push(socket.url());
  });
  await instrumentPage(page);
  if (options.seed) {
    await seedSession(context, options.seed.roomId, options.seed.session);
  }
  if (options.path) {
    await page.goto(options.path);
  }
  return { context, page, requests, wsUrls, interruption };
}

async function expectNoCriticalAxe(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations.filter(
    (violation) => violation.impact === 'critical'
  );
  expect(critical, `${label}: ${JSON.stringify(critical, null, 2)}`).toEqual([]);
}

async function activateCamera(page: Page): Promise<void> {
  await page.getByTestId('room-camera-activate').click();
  await expect(page.getByTestId('room-camera-video')).toBeVisible({
    timeout: 10_000
  });
  await expect(page.getByText('Kamera siap.', { exact: true })).toBeVisible();
}

async function markReady(page: Page): Promise<void> {
  const button = page.getByTestId('room-ready');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

async function runtimeSession(
  page: Page,
  roomId: string
): Promise<SessionSeed> {
  return page.evaluate((id) => {
    const raw = sessionStorage.getItem(`maybooth.room.${id}`);
    if (!raw) {
      throw new Error('sessionStorage room kosong');
    }
    return JSON.parse(raw) as SessionSeed;
  }, roomId);
}

async function createRoomDirect(
  apiBase: string,
  capacity: number,
  displayName: string
): Promise<CreateRoomDto> {
  const response = await apiCall<CreateRoomDto>(apiBase, 'POST', '/api/v1/rooms', {
    body: {
      capacity,
      display_name: displayName,
      consent: { accepted: true, policy_version: POLICY_VERSION }
    }
  });
  expect(response.status, response.raw).toBe(201);
  expect(response.body).not.toBeNull();
  return response.body!;
}

async function joinRoomDirect(
  apiBase: string,
  roomId: string,
  code: string,
  displayName: string
): Promise<JoinRoomDto> {
  const response = await apiCall<JoinRoomDto>(
    apiBase,
    'POST',
    `/api/v1/rooms/${roomId}/join`,
    {
      body: {
        code,
        display_name: displayName,
        consent: { accepted: true, policy_version: POLICY_VERSION }
      }
    }
  );
  expect(response.status, response.raw).toBe(201);
  expect(response.body).not.toBeNull();
  return response.body!;
}

async function uploadFixtureFrame(
  apiBase: string,
  roomId: string,
  token: string,
  key: string,
  fixtureName = 'valid-1.png'
): Promise<ApiResult<FrameUploadDto>> {
  const bytes = fs.readFileSync(path.join(FIXTURE_DIR, fixtureName));
  return apiCall<FrameUploadDto>(apiBase, 'POST', `/api/v1/rooms/${roomId}/frames`, {
    token,
    binary: bytes,
    contentType: 'image/png',
    headers: { 'Idempotency-Key': key }
  });
}

async function prepareRoomViaUiHost(
  page: Page,
  capacity: number,
  name: string
): Promise<{ roomId: string; code: string }> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Room', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Buat room baru'
  );
  await page.getByTestId(`room-capacity-${capacity}`).check();
  await page.locator('#room-display-name').fill(name);
  await page.getByTestId('room-submit').click();
  await expect(page.getByTestId('consent-dialog')).toBeVisible();
  await page.getByTestId('consent-accept').click();
  await expect(page.getByTestId('room-lobby')).toBeVisible();
  const roomId = new URL(page.url()).pathname.split('/').pop() ?? '';
  const code = (
    (await page.getByTestId('room-code').textContent()) ?? ''
  ).trim();
  return { roomId, code };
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
}

test.describe('room live S6', () => {
  test.skip(!LIVE, 'S6 live hanya berjalan dengan S6_LIVE=1 dan backend lokal');

  test('alur penuh live kapasitas 2, 3, 4: PNG HD identik, egress same-origin, axe', async ({
    browser
  }) => {
    ensureDir(EVIDENCE_DIR);
    const summary: Array<Record<string, unknown>> = [];
    for (const capacity of [2, 3, 4] as const) {
      const opened: LivePage[] = [];
      const startedAt = Date.now();
      try {
        const host = await openLivePage(browser);
        opened.push(host);
        const { roomId, code } = await prepareRoomViaUiHost(
          host.page,
          capacity,
          'Host S6'
        );
        expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
        const inviteUrl = `${APP_ORIGIN}/room/${roomId}#kode=${code}`;

        const participants: LivePage[] = [];
        for (let index = 1; index < capacity; index += 1) {
          const participant = await openLivePage(browser);
          opened.push(participant);
          participants.push(participant);
          await joinRoomViaUi(
            participant.page,
            inviteUrl,
            `Peserta S6 ${index}`
          );
          expect(participant.page.url()).not.toContain('#kode=');
        }

        // Pengaturan pembuat diterapkan dan tersinkron ke peserta.
        await host.page.getByTestId('room-design-film-perak').click();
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
        if (capacity === 2) {
          await host.page.getByTestId('room-backdrop-latar-krem').click();
          await expect(
            participants[0]!.page.getByTestId('room-summary-backdrop')
          ).toHaveText('Studio Krem');
        }
        await host.page.getByTestId('room-countdown-3').click();
        await expect(
          participants[0]!.page.getByTestId('room-summary-countdown')
        ).toHaveText('3 detik');

        await expectNoCriticalAxe(host.page, `lobby live cap ${capacity}`);
        await host.page.screenshot({
          path: path.join(EVIDENCE_DIR, `flow-cap${capacity}-lobby-host.png`)
        });
        await expect(host.page.locator('body')).not.toContainText(
          /semua diproses di perangkat/i
        );

        for (const openedPage of opened) {
          await activateCamera(openedPage.page);
        }
        for (const openedPage of opened) {
          await markReady(openedPage.page);
        }
        await expect(host.page.getByTestId('room-start')).toBeEnabled();
        await host.page.getByTestId('room-start').click();
        for (const openedPage of opened) {
          await expect(
            openedPage.page.getByTestId('room-capture')
          ).toBeVisible();
        }
        await expect(host.page.getByTestId('room-countdown')).toBeVisible();
        await host.page.screenshot({
          path: path.join(EVIDENCE_DIR, `flow-cap${capacity}-capture-host.png`)
        });

        for (const openedPage of opened) {
          await expect(
            openedPage.page.getByTestId('room-result')
          ).toBeVisible({ timeout: 45_000 });
          const preview = openedPage.page.getByTestId('room-result-preview');
          await expect(preview).toBeVisible({ timeout: 30_000 });
          await expect
            .poll(
              async () =>
                preview.evaluate((element) => {
                  const image = element as HTMLImageElement;
                  return [image.naturalWidth, image.naturalHeight];
                }),
              { timeout: 30_000 }
            )
            .toEqual([900, 2700]);
        }
        await expectNoCriticalAxe(host.page, `hasil live cap ${capacity}`);
        await host.page.screenshot({
          path: path.join(EVIDENCE_DIR, `flow-cap${capacity}-result-host.png`)
        });
        await participants[0]!.page.screenshot({
          path: path.join(
            EVIDENCE_DIR,
            `flow-cap${capacity}-result-participant.png`
          )
        });

        // Unduh PNG HD dari semua pihak dan bandingkan hash.
        const hashes: string[] = [];
        for (const [index, openedPage] of opened.entries()) {
          const downloadPromise = openedPage.page.waitForEvent('download', {
            timeout: 30_000
          });
          await openedPage.page.getByTestId('room-download').click();
          const download = await downloadPromise;
          expect(await download.failure()).toBeNull();
          const target = path.join(
            EVIDENCE_DIR,
            `flow-cap${capacity}-p${index}.png`
          );
          await download.saveAs(target);
          const buffer = fs.readFileSync(target);
          const png = parsePng(buffer);
          expect(png.width).toBe(900);
          expect(png.height).toBe(2700);
          expect(download.suggestedFilename()).toBe(
            `maybooth-strip-${capacity}.png`
          );
          hashes.push(sha256(buffer));
        }
        expect(new Set(hashes).size).toBe(1);

        // Audit egress & penyimpanan token.
        const sessions = await Promise.all(
          opened.map((openedPage) =>
            runtimeSession(openedPage.page, roomId)
          )
        );
        const tokens = sessions.map((session) => session.token);
        const allRequests = opened.flatMap((openedPage) => openedPage.requests);
        const httpRequests = allRequests.filter((entry) =>
          entry.url.startsWith('http')
        );
        const foreignOrigins = httpRequests
          .map((entry) => new URL(entry.url).origin)
          .filter((origin) => origin !== APP_ORIGIN);
        expect(foreignOrigins).toEqual([]);
        for (const entry of httpRequests) {
          for (const token of tokens) {
            expect(entry.url).not.toContain(token);
          }
        }
        const wsUrls = opened.flatMap((openedPage) => openedPage.wsUrls);
        expect(wsUrls.length).toBeGreaterThanOrEqual(capacity);
        for (const wsUrl of wsUrls) {
          expect(wsUrl.startsWith('ws://127.0.0.1:4173/')).toBe(true);
          expect(wsUrl).toContain(`/api/v1/rooms/${roomId}/events?ticket=`);
          for (const token of tokens) {
            expect(wsUrl).not.toContain(token);
          }
        }
        for (const [index, openedPage] of opened.entries()) {
          const storage = await openedPage.page.evaluate(() => ({
            local: JSON.stringify(Object.entries(localStorage)),
            session: JSON.stringify(Object.entries(sessionStorage))
          }));
          expect(storage.local).not.toContain(tokens[index]!);
          expect(storage.session).toContain(tokens[index]!);
        }
        const uploads = allRequests.filter(
          (entry) =>
            entry.method === 'POST' &&
            entry.url.endsWith(`/api/v1/rooms/${roomId}/frames`)
        );
        expect(uploads).toHaveLength(capacity);
        for (const upload of uploads) {
          expect(upload.hasAuth).toBe(true);
          expect(upload.idempotencyKey).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
        }

        // Ukur countdown pada alur penuh juga (tanpa profil latensi).
        const captureSnap = await apiCall<RoomSnapshotDto>(
          API_BASE,
          'GET',
          `/api/v1/rooms/${roomId}`,
          { token: tokens[0] }
        );
        const captureAt = captureSnap.body?.room.capture_at ?? null;
        const countdown = [];
        for (const [index, openedPage] of opened.entries()) {
          const data = await readInstrumentation(openedPage.page);
          const offset = data.medianOffsetMs;
          const delta =
            captureAt && data.countdownZeroAtMs !== null && offset !== null
              ? data.countdownZeroAtMs + offset - Date.parse(captureAt)
              : null;
          countdown.push({
            participant: index,
            syncSampleCount: data.syncSamples.length,
            medianOffsetMs: offset,
            countdownZeroAtMs: data.countdownZeroAtMs,
            deltaMs: delta
          });
        }

        const record = {
          capacity,
          result: 'pass',
          durationMs: Date.now() - startedAt,
          pngDimensions: [900, 2700],
          pngSha256: hashes,
          identical: true,
          screenshots: [
            `flow-cap${capacity}-lobby-host.png`,
            `flow-cap${capacity}-capture-host.png`,
            `flow-cap${capacity}-result-host.png`,
            `flow-cap${capacity}-result-participant.png`
          ],
          axeCritical: 0,
          settings: {
            design: capacity === 2 ? 'film-perak + latar-krem' : 'film-perak',
            paper: 'kertas-krem',
            filter: 'hangat',
            countdownSeconds: 3
          },
          egress: {
            requestCount: httpRequests.length,
            foreignOrigins: foreignOrigins.length,
            tokenInUrl: false,
            tokenInLocalStorage: false,
            wsTicketOnly: true,
            frameUploadsWithAuth: uploads.length,
            frameUploadsWithIdempotencyKey: uploads.every((entry) =>
              Boolean(entry.idempotencyKey)
            )
          },
          countdown
        };
        writeEvidenceJson(`flow-cap${capacity}.json`, record);
        summary.push(record);
      } finally {
        for (const openedPage of opened) {
          await openedPage.context.close().catch(() => undefined);
        }
      }
    }
    writeEvidenceJson('flow-summary.json', summary);
  });

  test('P-05/AC-34: 5 pengulangan kapasitas 2/3/4, latensi 100 ms jitter ±40 ms, pairwise ≤250 ms', async ({
    browser
  }) => {
    test.setTimeout(420_000);
    ensureDir(EVIDENCE_DIR);
    const summary: Array<Record<string, unknown>> = [];
    for (const capacity of [2, 3, 4] as const) {
      for (let repetition = 1; repetition <= 5; repetition += 1) {
        const delayLog: DelayLog = { httpDelaysMs: [], wsDelaysMs: [] };
        const opened: Array<LivePage & { role: string }> = [];
        const delayFile = `network-delays-cap${capacity}-rep${repetition}.json`;
        let captureAt = '';
        let replicationRecord: Record<string, unknown> = {};
        try {
          const created = await createRoomDirect(
            API_BASE,
            capacity,
            `Sync ${capacity}-${repetition}`
          );
          const roomId = created.snapshot.room.id;
          const code = created.invite.code;
          const patch = await apiCall<RoomSnapshotDto>(
            API_BASE,
            'PATCH',
            `/api/v1/rooms/${roomId}/settings`,
            {
              token: created.token,
              body: { countdown_seconds: 3 }
            }
          );
          expect(patch.status, patch.raw).toBe(200);
          const members: Array<{
            role: 'host' | 'participant';
            session: SessionSeed;
          }> = [
            {
              role: 'host',
              session: {
                token: created.token,
                memberId: created.member.id,
                role: 'host'
              }
            }
          ];
          for (let index = 1; index < capacity; index += 1) {
            const joined = await joinRoomDirect(
              API_BASE,
              roomId,
              code,
              `Sync P${index}`
            );
            members.push({
              role: 'participant',
              session: {
                token: joined.token,
                memberId: joined.member.id,
                role: 'participant'
              }
            });
          }
          for (const member of members) {
            const live = await openLivePage(browser, {
              latency: { profile: LATENCY_PROFILE, log: delayLog },
              seed: { roomId, session: member.session },
              path: `/room/${roomId}`
            });
            opened.push({ ...live, role: member.role });
          }
          for (const live of opened) {
            await expect(live.page.getByTestId('room-lobby')).toBeVisible({
              timeout: 20_000
            });
            await activateCamera(live.page);
            await markReady(live.page);
          }
          const hostPage = opened[0]!;
          await expect(hostPage.page.getByTestId('room-start')).toBeEnabled();
          // Pastikan 3 sampel time_sync sudah terkumpul sebelum mulai.
          for (const live of opened) {
            await expect
              .poll(
                async () => (await readInstrumentation(live.page)).syncSamples.length,
                { timeout: 10_000 }
              )
              .toBeGreaterThanOrEqual(3);
          }
          await hostPage.page.getByTestId('room-start').click();
          for (const live of opened) {
            await expect(live.page.getByTestId('room-capture')).toBeVisible({
              timeout: 10_000
            });
          }
          const snapshot = await apiCall<RoomSnapshotDto>(
            API_BASE,
            'GET',
            `/api/v1/rooms/${roomId}`,
            { token: members[0]!.session.token }
          );
          expect(snapshot.status).toBe(200);
          captureAt = snapshot.body?.room.capture_at ?? '';
          expect(captureAt).not.toBe('');

          for (const live of opened) {
            await expect
              .poll(
                async () => {
                  const data = await readInstrumentation(live.page);
                  return (
                    data.countdownZeroAtMs !== null &&
                    data.medianOffsetMs !== null
                  );
                },
                { timeout: 10_000 }
              )
              .toBe(true);
          }

          const participantRecords = [];
          for (const [index, live] of opened.entries()) {
            const data = await readInstrumentation(live.page);
            const offset = data.medianOffsetMs;
            expect(data.syncSamples.length).toBeGreaterThanOrEqual(3);
            expect(offset).not.toBeNull();
            expect(data.countdownZeroAtMs).not.toBeNull();
            const deltaMs =
              data.countdownZeroAtMs! + offset! - Date.parse(captureAt);
            participantRecords.push({
              index,
              role: live.role,
              syncSamples: data.syncSamples.map((sample) => ({
                offsetMs: Number(sample.offset_ms.toFixed(2)),
                roundTripMs: Number(sample.round_trip_ms.toFixed(2)),
                serverTimeMs: sample.server_time_ms
              })),
              medianOffsetMs: Number(offset!.toFixed(2)),
              countdownZeroAtMs: Number(data.countdownZeroAtMs!.toFixed(2)),
              deltaMs: Number(deltaMs.toFixed(2)),
              countdownSeen: data.countdownSeen
            });
          }
          const deltas = participantRecords.map((entry) => entry.deltaMs);
          const spreadMs = Math.max(...deltas) - Math.min(...deltas);
          const pass = spreadMs <= 250;
          replicationRecord = {
            capacity,
            repetition,
            networkProfile: LATENCY_PROFILE,
            captureAt,
            participants: participantRecords,
            pairwiseSpreadMs: Number(spreadMs.toFixed(2)),
            thresholdMs: 250,
            pass
          };
          writeEvidenceJson(
            `countdown-cap${capacity}-rep${repetition}.json`,
            replicationRecord
          );
          summary.push({
            capacity,
            repetition,
            pairwiseSpreadMs: replicationRecord.pairwiseSpreadMs,
            pass
          });
          expect(spreadMs, JSON.stringify(replicationRecord)).toBeLessThanOrEqual(
            250
          );
          // Selesaikan unggahan agar room mencapai result_available sebelum ditutup.
          await expect(hostPage.page.getByTestId('room-result')).toBeVisible({
            timeout: 30_000
          });
        } finally {
          const summarize = (values: number[]) =>
            values.length === 0
              ? { count: 0, min: null, max: null, mean: null }
              : {
                  count: values.length,
                  min: Math.min(...values),
                  max: Math.max(...values),
                  mean:
                    Math.round(
                      (values.reduce((sum, value) => sum + value, 0) /
                        values.length) *
                        100
                    ) / 100
                };
          writeEvidenceJson(delayFile, {
            capacity,
            repetition,
            profile: LATENCY_PROFILE,
            http: summarize(delayLog.httpDelaysMs),
            ws: summarize(delayLog.wsDelaysMs),
            httpDelaysMs: delayLog.httpDelaysMs,
            wsDelaysMs: delayLog.wsDelaysMs,
            captureAt,
            pass:
              typeof replicationRecord.pass === 'boolean'
                ? replicationRecord.pass
                : false
          });
          for (const live of opened) {
            await live.context.close().catch(() => undefined);
          }
        }
      }
    }
    writeEvidenceJson('countdown-summary.json', summary);
  });

  test('AC-35: putus total 3 detik pada waiting, capturing, result_available lalu resume', async ({
    browser
  }, testInfo) => {
    const opened: LivePage[] = [];
    const report: Record<string, unknown> = {};
    try {
      const created = await createRoomDirect(API_BASE, 2, 'Net Host');
      const roomId = created.snapshot.room.id;
      const code = created.invite.code;
      const joined = await joinRoomDirect(API_BASE, roomId, code, 'Net P1');
      await apiCall(API_BASE, 'PATCH', `/api/v1/rooms/${roomId}/settings`, {
        token: created.token,
        body: { countdown_seconds: 5 }
      });
      const host = await openLivePage(browser, {
        seed: {
          roomId,
          session: {
            token: created.token,
            memberId: created.member.id,
            role: 'host'
          }
        },
        path: `/room/${roomId}`
      });
      const participant = await openLivePage(browser, {
        interrupt: true,
        seed: {
          roomId,
          session: {
            token: joined.token,
            memberId: joined.member.id,
            role: 'participant'
          }
        },
        path: `/room/${roomId}`
      });
      const interruption = participant.interruption!;
      opened.push(host, participant);
      await expect(host.page.getByTestId('room-lobby')).toBeVisible();
      await expect(participant.page.getByTestId('room-lobby')).toBeVisible();
      await activateCamera(host.page);
      await activateCamera(participant.page);

      const snapshotOf = async (token: string) => {
        const response = await apiCall<RoomSnapshotDto>(
          API_BASE,
          'GET',
          `/api/v1/rooms/${roomId}`,
          { token }
        );
        return response;
      };
      const joinAttempt = async () =>
        apiCall<{ error: { code: string } }>(
          API_BASE,
          'POST',
          `/api/v1/rooms/${roomId}/join`,
          {
            body: {
              code,
              display_name: 'Net Late',
              consent: { accepted: true, policy_version: POLICY_VERSION }
            }
          }
        );

      // 1) waiting: offline 3 detik, pulih, snapshot konsisten, join tetap AC-33.
      const waitingOfflineStart = Date.now();
      interruption.setOffline(true);
      await sleep(3000);
      interruption.setOffline(false);
      const waitingOfflineMs = Date.now() - waitingOfflineStart;
      await expect
        .poll(
          async () =>
            participant.page
              .getByTestId('room-connection-status')
              .getAttribute('data-status'),
          { timeout: 10_000 }
        )
        .toBe('online');
      const waitingSnap = await snapshotOf(joined.token);
      const waitingJoin = await joinAttempt();
      await expect(participant.page.getByTestId('room-participant-count')).toHaveText(
        '2 dari 2 peserta'
      );
      report.waiting = {
        offlineMs: waitingOfflineMs,
        state: waitingSnap.body?.room.state,
        members: waitingSnap.body?.members.length,
        frames: waitingSnap.body?.frames.length,
        joinStatus: waitingJoin.status,
        joinCode: waitingJoin.body?.error.code,
        wsConnections: participant.wsUrls.length
      };

      // Lanjut siap dan mulai.
      await markReady(host.page);
      await markReady(participant.page);
      await host.page.getByTestId('room-start').click();
      await expect(host.page.getByTestId('room-capture')).toBeVisible();
      await expect(participant.page.getByTestId('room-capture')).toBeVisible();

      // 2) capturing (hitung mundur 5 detik): offline 3 detik segera setelah
      //    mulai, lalu pulih sebelum capture_at; tiket WS baru & snapshot
      //    memulihkan sesi, capture tetap jalan dan unggahan berhasil.
      const captureOfflineStart = Date.now();
      interruption.setOffline(true);
      await sleep(3000);
      interruption.setOffline(false);
      const captureOfflineMs = Date.now() - captureOfflineStart;
      await expect
        .poll(
          async () =>
            participant.page
              .getByTestId('room-connection-status')
              .getAttribute('data-status'),
          { timeout: 12_000 }
        )
        .toBe('online');
      const capturingSnap = await snapshotOf(joined.token);
      const capturingJoin = await joinAttempt();
      expect(capturingSnap.body?.room.state).toBe('capturing');
      expect(capturingJoin.status).toBe(409);
      expect(capturingJoin.body?.error.code).toBe('room_already_started');
      await expect(participant.page.getByTestId('room-result')).toBeVisible({
        timeout: 30_000
      });
      await expect(host.page.getByTestId('room-result')).toBeVisible({
        timeout: 30_000
      });
      report.capturing = {
        offlineMs: captureOfflineMs,
        stateAfterReconnect: capturingSnap.body?.room.state,
        members: capturingSnap.body?.members.length,
        framesAtReconnect: capturingSnap.body?.frames.length,
        joinStatus: capturingJoin.status,
        joinCode: capturingJoin.body?.error.code,
        wsConnections: participant.wsUrls.length
      };

      // 3) result_available: offline 3 detik, pulih, data tetap konsisten.
      const resultOfflineStart = Date.now();
      interruption.setOffline(true);
      await sleep(3000);
      interruption.setOffline(false);
      const resultOfflineMs = Date.now() - resultOfflineStart;
      await expect
        .poll(
          async () =>
            participant.page
              .getByTestId('room-connection-status')
              .getAttribute('data-status'),
          { timeout: 10_000 }
        )
        .toBe('online');
      await expect(participant.page.getByTestId('room-result-preview')).toBeVisible();
      const resultSnap = await snapshotOf(joined.token);
      report.result = {
        offlineMs: resultOfflineMs,
        state: resultSnap.body?.room.state,
        members: resultSnap.body?.members.length,
        frames: resultSnap.body?.frames.length,
        previewVisible: true,
        wsConnections: participant.wsUrls.length
      };
      await participant.page.screenshot({
        path: path.join(EVIDENCE_DIR, 'network-interruption-result.png')
      });

      expect(report.waiting).toMatchObject({
        state: 'waiting',
        members: 2,
        frames: 0,
        joinStatus: 409,
        joinCode: 'room_full'
      });
      expect(report.capturing).toMatchObject({
        stateAfterReconnect: 'capturing',
        members: 2,
        joinStatus: 409,
        joinCode: 'room_already_started'
      });
      expect(report.result).toMatchObject({
        state: 'result_available',
        members: 2,
        frames: 2
      });
      const tokens = [created.token, joined.token];
      for (const live of opened) {
        for (const wsUrl of live.wsUrls) {
          for (const token of tokens) {
            expect(wsUrl).not.toContain(token);
          }
          expect(wsUrl).toContain('/events?ticket=');
        }
      }
      expect(report.waiting).toMatchObject({ wsConnections: 2 });
      expect(report.capturing).toMatchObject({ wsConnections: 3 });
      expect(report.result).toMatchObject({ wsConnections: 4 });
      report.wsReconnects = participant.wsUrls.length;
      const tickets = participant.wsUrls.map(
        (wsUrl) => new URL(wsUrl).searchParams.get('ticket') ?? ''
      );
      expect(tickets.every((ticket) => ticket.length > 10)).toBe(true);
      expect(new Set(tickets).size).toBe(tickets.length);
      report.uniqueTickets = new Set(tickets).size;
      report.tokenInUrl = false;
      report.pass = true;
      writeEvidenceJson('network-interruption.json', report);
    } catch (error) {
      report.pass = false;
      report.error = String(error);
      writeEvidenceJson('network-interruption.json', report);
      await testInfo.attach('network-interruption-failure', {
        body: JSON.stringify(report, null, 2),
        contentType: 'application/json'
      });
      throw error;
    } finally {
      for (const live of opened) {
        await live.context.close().catch(() => undefined);
      }
    }
  });

  test('AC-33/AC-36: matriks otorisasi, isolasi lintas room, AC-33, consent, dan sentinel log', async () => {
    ensureDir(EVIDENCE_DIR);
    const matrix: Record<string, unknown> = {};
    const secrets: string[] = [];
    const createdA = await createRoomDirect(API_BASE, 2, 'Auth Host A');
    const roomA = createdA.snapshot.room.id;
    const codeA = createdA.invite.code;
    const joinedA = await joinRoomDirect(API_BASE, roomA, codeA, 'Auth P A');
    const createdB = await createRoomDirect(API_BASE, 2, 'Auth Host B');
    const roomB = createdB.snapshot.room.id;
    const codeB = createdB.invite.code;
    const joinedB = await joinRoomDirect(API_BASE, roomB, codeB, 'Auth P B');
    secrets.push(
      createdA.token,
      joinedA.token,
      createdB.token,
      joinedB.token,
      codeA,
      codeB,
      roomA,
      roomB
    );

    const forbiddenSettings = await apiCall<{ error: { code: string } }>(
      API_BASE,
      'PATCH',
      `/api/v1/rooms/${roomA}/settings`,
      { token: joinedA.token, body: { countdown_seconds: 10 } }
    );
    const forbiddenStart = await apiCall<{ error: { code: string } }>(
      API_BASE,
      'POST',
      `/api/v1/rooms/${roomA}/start`,
      { token: joinedA.token, body: {} }
    );
    const crossToken = await apiCall<{ error: { code: string } }>(
      API_BASE,
      'GET',
      `/api/v1/rooms/${roomB}`,
      { token: createdA.token }
    );
    const wrongCode = codeA === 'ZZZZ2345' ? 'YYYY2345' : 'ZZZZ2345';
    const invalidCode = await apiCall<{ error: { code: string } }>(
      API_BASE,
      'POST',
      `/api/v1/rooms/${roomA}/join`,
      {
        body: {
          code: wrongCode,
          display_name: 'Auth Salah',
          consent: { accepted: true, policy_version: POLICY_VERSION }
        }
      }
    );
    const fullJoin = await apiCall<{ error: { code: string } }>(
      API_BASE,
      'POST',
      `/api/v1/rooms/${roomA}/join`,
      {
        body: {
          code: codeA,
          display_name: 'Auth Penuh',
          consent: { accepted: true, policy_version: POLICY_VERSION }
        }
      }
    );
    expect(forbiddenSettings.body?.error.code).toBe('forbidden');
    expect(forbiddenStart.body?.error.code).toBe('forbidden');
    expect(crossToken.body?.error.code).toBe('forbidden');
    expect(invalidCode.body?.error.code).toBe('invalid_join_code');
    expect(fullJoin.body?.error.code).toBe('room_full');
    matrix.authorization = {
      participantPatchSettings: {
        status: forbiddenSettings.status,
        code: forbiddenSettings.body?.error.code
      },
      participantStart: {
        status: forbiddenStart.status,
        code: forbiddenStart.body?.error.code
      },
      tokenRoomALetakRoomB: {
        status: crossToken.status,
        code: crossToken.body?.error.code
      },
      invalidJoinCode: {
        status: invalidCode.status,
        code: invalidCode.body?.error.code
      },
      fullRoomJoin: { status: fullJoin.status, code: fullJoin.body?.error.code }
    };

    // Mulai kedua room lalu unggah frame untuk menguji isolasi media.
    for (const [roomId, hostToken, participantToken] of [
      [roomA, createdA.token, joinedA.token],
      [roomB, createdB.token, joinedB.token]
    ] as const) {
      await apiCall(API_BASE, 'POST', `/api/v1/rooms/${roomId}/ready`, {
        token: hostToken,
        body: { ready: true }
      });
      await apiCall(API_BASE, 'POST', `/api/v1/rooms/${roomId}/ready`, {
        token: participantToken,
        body: { ready: true }
      });
      const start = await apiCall(API_BASE, 'POST', `/api/v1/rooms/${roomId}/start`, {
        token: hostToken,
        body: {}
      });
      expect(start.status).toBe(200);
    }
    const startedJoin = await apiCall<{ error: { code: string } }>(
      API_BASE,
      'POST',
      `/api/v1/rooms/${roomA}/join`,
      {
        body: {
          code: codeA,
          display_name: 'Auth Telat',
          consent: { accepted: true, policy_version: POLICY_VERSION }
        }
      }
    );
    const uploadA1 = await uploadFixtureFrame(
      API_BASE,
      roomA,
      createdA.token,
      'auth-room-a-key-0001',
      'valid-1.png'
    );
    const uploadA2 = await uploadFixtureFrame(
      API_BASE,
      roomA,
      joinedA.token,
      'auth-room-a-key-0002',
      'valid-2.png'
    );
    const uploadB1 = await uploadFixtureFrame(
      API_BASE,
      roomB,
      createdB.token,
      'auth-room-b-key-0001',
      'valid-3.png'
    );
    const uploadB2 = await uploadFixtureFrame(
      API_BASE,
      roomB,
      joinedB.token,
      'auth-room-b-key-0002',
      'valid-4.png'
    );
    for (const upload of [uploadA1, uploadA2, uploadB1, uploadB2]) {
      expect(upload.status, upload.raw).toBe(201);
    }
    const frameB = uploadB1.body!.frame.id;
    const frameA = uploadA1.body!.frame.id;
    secrets.push(frameA, frameB);

    const contentPathA = `/api/v1/rooms/${roomA}/frames/${frameA}/content`;
    const crossFrame = await apiCall(
      API_BASE,
      'GET',
      `/api/v1/rooms/${roomA}/frames/${frameB}/content`,
      { token: createdA.token }
    );
    const crossRoomContent = await apiCall(
      API_BASE,
      'GET',
      `/api/v1/rooms/${roomB}/frames/${frameB}/content`,
      { token: createdA.token }
    );
    const noAuthContent = await apiCall(API_BASE, 'GET', contentPathA);
    const wrongFrame = await apiCall(
      API_BASE,
      'GET',
      `/api/v1/rooms/${roomA}/frames/44444444-4444-4444-8444-444444444444/content`,
      { token: createdA.token }
    );
    const okContent = await apiCall(API_BASE, 'GET', contentPathA, {
      token: joinedA.token
    });
    expect(crossFrame.status).toBe(404);
    expect((crossFrame.body as { error?: { code?: string } })?.error?.code).toBe(
      'frame_not_found'
    );
    expect(crossRoomContent.status).toBe(403);
    expect(noAuthContent.status).toBe(401);
    expect(wrongFrame.status).toBe(404);
    expect(okContent.status).toBe(200);
    expect(okContent.headers.get('content-type')).toBe('image/jpeg');
    expect(okContent.headers.get('cache-control')).toBe('private, no-store');
    expect(okContent.headers.get('x-content-type-options')).toBe('nosniff');
    matrix.isolation = {
      crossRoomFrame: { status: crossFrame.status, code: 'frame_not_found' },
      crossRoomTokenOnContent: { status: crossRoomContent.status, code: 'forbidden' },
      noAuthContent: { status: noAuthContent.status, code: 'invalid_credential' },
      missingFrame: { status: wrongFrame.status, code: 'frame_not_found' },
      authorizedContent: {
        status: okContent.status,
        contentType: okContent.headers.get('content-type'),
        cacheControl: okContent.headers.get('cache-control'),
        xContentTypeOptions: okContent.headers.get('x-content-type-options')
      },
      joinAfterStarted: {
        status: startedJoin.status,
        code: startedJoin.body?.error.code
      }
    };

    // Sentinel log: nama terlalu panjang ditolak tanpa gema; nama valid,
    // token, kode, tiket, dan byte media bertanda tidak boleh masuk log API.
    const mediaMarker = `S6_SYNTHETIC_MEDIA_MARKER_${crypto
      .randomBytes(3)
      .toString('hex')}`;
    const fullNameSentinel = `S6_SYNTHETIC_NAME_SENTINEL_${crypto
      .randomBytes(3)
      .toString('hex')}`;
    const shortNameSentinel = `S6_NAME_SENTINEL_${crypto
      .randomBytes(2)
      .toString('hex')}`;
    secrets.push(mediaMarker, fullNameSentinel, shortNameSentinel);
    const rejectedName = await apiCall<{ error?: { code?: string } }>(
      API_BASE,
      'POST',
      '/api/v1/rooms',
      {
        body: {
          capacity: 2,
          display_name: fullNameSentinel,
          consent: { accepted: true, policy_version: POLICY_VERSION }
        }
      }
    );
    expect(rejectedName.status).toBe(422);
    expect(rejectedName.raw).not.toContain(fullNameSentinel);
    const sentinelRoom = await apiCall<CreateRoomDto>(
      API_BASE,
      'POST',
      '/api/v1/rooms',
      {
        body: {
          capacity: 2,
          display_name: shortNameSentinel,
          consent: { accepted: true, policy_version: POLICY_VERSION }
        }
      }
    );
    expect(sentinelRoom.status).toBe(201);
    const sentinelRoomId = sentinelRoom.body!.snapshot.room.id;
    const sentinelJoin = await joinRoomDirect(
      API_BASE,
      sentinelRoomId,
      sentinelRoom.body!.invite.code,
      'Sentinel P'
    );
    secrets.push(
      sentinelRoom.body!.token,
      sentinelJoin.token,
      sentinelRoom.body!.invite.code,
      sentinelRoomId
    );
    const ticket = await apiCall<{ ticket: string }>(
      API_BASE,
      'POST',
      `/api/v1/rooms/${sentinelRoomId}/events-ticket`,
      { token: sentinelRoom.body!.token, body: {} }
    );
    expect(ticket.status).toBe(201);
    secrets.push(ticket.body!.ticket);
    await apiCall(API_BASE, 'PATCH', `/api/v1/rooms/${sentinelRoomId}/settings`, {
      token: sentinelRoom.body!.token,
      body: { countdown_seconds: 3 }
    });
    await apiCall(API_BASE, 'POST', `/api/v1/rooms/${sentinelRoomId}/ready`, {
      token: sentinelRoom.body!.token,
      body: { ready: true }
    });
    await apiCall(API_BASE, 'POST', `/api/v1/rooms/${sentinelRoomId}/ready`, {
      token: sentinelJoin.token,
      body: { ready: true }
    });
    await apiCall(API_BASE, 'POST', `/api/v1/rooms/${sentinelRoomId}/start`, {
      token: sentinelRoom.body!.token,
      body: {}
    });
    const pngFixture = fs.readFileSync(path.join(FIXTURE_DIR, 'valid-1.png'));
    const markedPng = Buffer.concat([pngFixture, Buffer.from(mediaMarker, 'latin1')]);
    const markedUpload = await apiCall<FrameUploadDto>(
      API_BASE,
      'POST',
      `/api/v1/rooms/${sentinelRoomId}/frames`,
      {
        token: sentinelRoom.body!.token,
        binary: markedPng,
        contentType: 'image/png',
        headers: { 'Idempotency-Key': 'sentinel-marker-key-0001' }
      }
    );
    expect(markedUpload.status, markedUpload.raw).toBe(201);
    expect(markedUpload.raw).not.toContain(mediaMarker);
    const secondUpload = await uploadFixtureFrame(
      API_BASE,
      sentinelRoomId,
      sentinelJoin.token,
      'sentinel-marker-key-0002',
      'valid-2.png'
    );
    expect(secondUpload.status, secondUpload.raw).toBe(201);

    const logPath = process.env.S6_MAIN_API_LOG;
    let sentinelResult: Record<string, unknown> = {
      logPathConfigured: false
    };
    if (logPath) {
      await sleep(300);
      const logText = fs.readFileSync(logPath, 'utf8');
      const leaks = secrets
        .filter((secret) => secret.length > 0 && logText.includes(secret))
        .length;
      expect(leaks).toBe(0);
      expect(logText.includes('Bearer ')).toBe(false);
      expect(/[?&]ticket=/.test(logText)).toBe(false);
      sentinelResult = {
        logPathConfigured: true,
        sentinelCount: secrets.length,
        sentinelLeaks: leaks,
        bearerTokenInLog: false,
        ticketQueryInLog: false,
        hasRequestId: logText.includes('request_id='),
        hasRoutePattern: logText.includes('route=/api/v1/rooms/{id}'),
        hasErrorCode: logText.includes('error_code=validation_failed'),
        hasCleanupSummary: logText.includes('msg=room_cleanup'),
        logBytes: Buffer.byteLength(logText)
      };
      expect(sentinelResult.hasRequestId).toBe(true);
      expect(sentinelResult.hasRoutePattern).toBe(true);
      expect(sentinelResult.hasCleanupSummary).toBe(true);
    }
    matrix.sentinel = sentinelResult;
    writeEvidenceJson('authorization-matrix.json', matrix);
  });

  test('AC-37/CP-23 live lifecycle: waiting_expired, capture_incomplete, retensi, host_closed, cleanup', async () => {
    test.setTimeout(120_000);
    const lifecycleBase = process.env.S6_LIFECYCLE_API_BASE;
    const lifecycleDb = process.env.S6_LIFECYCLE_DB_URL;
    const lifecycleMediaDir = process.env.S6_LIFECYCLE_MEDIA_DIR;
    test.skip(
      !lifecycleBase || !lifecycleDb || !lifecycleMediaDir,
      'Butuh S6_LIFECYCLE_API_BASE, S6_LIFECYCLE_DB_URL, S6_LIFECYCLE_MEDIA_DIR'
    );
    const base = lifecycleBase!;
    const dbUrl = lifecycleDb!;
    const mediaDir = lifecycleMediaDir!;
    ensureDir(EVIDENCE_DIR);
    const report: Record<string, unknown> = {};

    const psql = (sql: string): string =>
      execFileSync('psql', [dbUrl, '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
        encoding: 'utf8'
      }).trim();
    const roomCounts = (roomId: string) => {
      const rooms = Number(
        psql(`SELECT count(*) FROM rooms WHERE id = '${roomId}'::uuid`)
      );
      const members = Number(
        psql(`SELECT count(*) FROM room_members WHERE room_id = '${roomId}'::uuid`)
      );
      const frames = Number(
        psql(`SELECT count(*) FROM room_frames WHERE room_id = '${roomId}'::uuid`)
      );
      const idem = Number(
        psql(
          `SELECT count(*) FROM room_frame_idempotency WHERE room_id = '${roomId}'::uuid`
        )
      );
      const roomDir = path.join(mediaDir, 'rooms', roomId);
      const files = fs.existsSync(roomDir) ? fs.readdirSync(roomDir).length : 0;
      return { rooms, members, frames, idem, files, dirExists: fs.existsSync(roomDir) };
    };
    const waitForGone = async (roomId: string, timeoutMs = 15_000) => {
      const started = Date.now();
      let counts = roomCounts(roomId);
      while (
        Date.now() - started < timeoutMs &&
        (counts.rooms > 0 ||
          counts.members > 0 ||
          counts.frames > 0 ||
          counts.idem > 0 ||
          counts.files > 0)
      ) {
        await sleep(100);
        counts = roomCounts(roomId);
      }
      return { elapsedMs: Date.now() - started, counts };
    };

    // 1) waiting_expired.
    const waiting = await createRoomDirect(base, 2, 'Life Wait');
    const waitingId = waiting.snapshot.room.id;
    const waitingSleep = Date.parse(waiting.snapshot.room.expires_at) - Date.now() + 60;
    if (waitingSleep > 0) {
      await sleep(waitingSleep);
    }
    const waitingGet = await apiCall<{ error: { code: string } }>(
      base,
      'GET',
      `/api/v1/rooms/${waitingId}`,
      { token: waiting.token }
    );
    const waitingJoin = await apiCall<{ error: { code: string } }>(
      base,
      'POST',
      `/api/v1/rooms/${waitingId}/join`,
      {
        body: {
          code: waiting.invite.code,
          display_name: 'Life Late',
          consent: { accepted: true, policy_version: POLICY_VERSION }
        }
      }
    );
    const waitingGone = await waitForGone(waitingId);
    expect(waitingGet.status).toBe(410);
    expect(waitingGet.body?.error.code).toBe('room_expired');
    expect(waitingJoin.status).toBe(410);
    expect(waitingJoin.body?.error.code).toBe('room_expired');
    expect(waitingGone.counts).toEqual({
      rooms: 0,
      members: 0,
      frames: 0,
      idem: 0,
      files: 0,
      dirExists: false
    });
    report.waitingExpired = {
      getStatus: waitingGet.status,
      getCode: waitingGet.body?.error.code,
      joinStatus: waitingJoin.status,
      joinCode: waitingJoin.body?.error.code,
      cleanup: waitingGone
    };

    // 2) capture_incomplete.
    const capture = await createRoomDirect(base, 2, 'Life Capture');
    const captureId = capture.snapshot.room.id;
    const captureJoin = await joinRoomDirect(
      base,
      captureId,
      capture.invite.code,
      'Life Capture P'
    );
    await apiCall(base, 'PATCH', `/api/v1/rooms/${captureId}/settings`, {
      token: capture.token,
      body: { countdown_seconds: 3 }
    });
    await apiCall(base, 'POST', `/api/v1/rooms/${captureId}/ready`, {
      token: capture.token,
      body: { ready: true }
    });
    await apiCall(base, 'POST', `/api/v1/rooms/${captureId}/ready`, {
      token: captureJoin.token,
      body: { ready: true }
    });
    const captureStart = await apiCall<RoomSnapshotDto>(
      base,
      'POST',
      `/api/v1/rooms/${captureId}/start`,
      { token: capture.token, body: {} }
    );
    expect(captureStart.status).toBe(200);
    const captureDeadline = captureStart.body!.room.capture_deadline!;
    const deadlineMs = Date.parse(captureDeadline);
    let captureStatus = 0;
    let captureCode = '';
    const captureResume = deadlineMs - 40 - Date.now();
    if (captureResume > 0) {
      await sleep(captureResume);
    }
    while (Date.now() < deadlineMs + 1500) {
      const check = await apiCall<{ error: { code: string } }>(
        base,
        'GET',
        `/api/v1/rooms/${captureId}`,
        { token: capture.token }
      );
      captureStatus = check.status;
      captureCode = check.body?.error?.code ?? '';
      if (check.status === 410 && captureCode === 'room_closed') {
        break;
      }
      await sleep(5);
    }
    expect(captureStatus).toBe(410);
    expect(captureCode).toBe('room_closed');
    const captureGone = await waitForGone(captureId);
    expect(captureGone.counts.rooms).toBe(0);
    report.captureIncomplete = {
      deadline: captureDeadline,
      getStatus: captureStatus,
      getCode: captureCode,
      cleanup: captureGone
    };

    // 3) result_available -> retensi habis -> 410 media_expired/room_expired ->
    //    berkas & baris dihapus.
    const retention = await createRoomDirect(base, 2, 'Life Retensi');
    const retentionId = retention.snapshot.room.id;
    const retentionJoin = await joinRoomDirect(
      base,
      retentionId,
      retention.invite.code,
      'Life Retensi P'
    );
    await apiCall(base, 'PATCH', `/api/v1/rooms/${retentionId}/settings`, {
      token: retention.token,
      body: { countdown_seconds: 3 }
    });
    await apiCall(base, 'POST', `/api/v1/rooms/${retentionId}/ready`, {
      token: retention.token,
      body: { ready: true }
    });
    await apiCall(base, 'POST', `/api/v1/rooms/${retentionId}/ready`, {
      token: retentionJoin.token,
      body: { ready: true }
    });
    await apiCall(base, 'POST', `/api/v1/rooms/${retentionId}/start`, {
      token: retention.token,
      body: {}
    });
    const upload1 = await uploadFixtureFrame(
      base,
      retentionId,
      retention.token,
      'life-retention-key-0001',
      'valid-1.png'
    );
    const upload2 = await uploadFixtureFrame(
      base,
      retentionId,
      retentionJoin.token,
      'life-retention-key-0002',
      'valid-2.png'
    );
    expect(upload1.status, upload1.raw).toBe(201);
    expect(upload2.status, upload2.raw).toBe(201);
    expect(upload2.body?.room_state).toBe('result_available');
    const mediaDeleteAt = upload2.body!.media_delete_at!;
    const frameId1 = upload1.body!.frame.id;
    const contentPath = `/api/v1/rooms/${retentionId}/frames/${frameId1}/content`;
    const beforeContent = await apiCall(base, 'GET', contentPath, {
      token: retention.token
    });
    expect(beforeContent.status).toBe(200);
    expect(beforeContent.headers.get('content-type')).toBe('image/jpeg');
    expect(beforeContent.headers.get('cache-control')).toBe('private, no-store');
    expect(beforeContent.headers.get('x-content-type-options')).toBe('nosniff');
    const filesBefore = roomCounts(retentionId);
    expect(filesBefore.files).toBe(2);
    expect(filesBefore.frames).toBe(2);
    const dbStateBefore = psql(
      `SELECT state || '|' || coalesce(close_reason,'') FROM rooms WHERE id = '${retentionId}'::uuid`
    );
    expect(dbStateBefore).toBe('result_available|');
    const sleepToExpiry = Date.parse(mediaDeleteAt) - Date.now() + 60;
    if (sleepToExpiry > 0) {
      await sleep(sleepToExpiry);
    }
    const afterContent = await apiCall<{ error: { code: string } }>(
      base,
      'GET',
      contentPath,
      { token: retention.token }
    );
    const afterSnapshot = await apiCall<{ error: { code: string } }>(
      base,
      'GET',
      `/api/v1/rooms/${retentionId}`,
      { token: retention.token }
    );
    expect(afterContent.status).toBe(410);
    expect(afterContent.body?.error.code).toBe('media_expired');
    expect(afterSnapshot.status).toBe(410);
    expect(afterSnapshot.body?.error.code).toBe('room_expired');
    const dbStateAfter = psql(
      `SELECT state || '|' || coalesce(close_reason,'') FROM rooms WHERE id = '${retentionId}'::uuid`
    );
    const retentionGone = await waitForGone(retentionId);
    expect(retentionGone.counts).toEqual({
      rooms: 0,
      members: 0,
      frames: 0,
      idem: 0,
      files: 0,
      dirExists: false
    });
    report.retention = {
      mediaDeleteAt,
      before: {
        contentStatus: beforeContent.status,
        contentType: beforeContent.headers.get('content-type'),
        cacheControl: beforeContent.headers.get('cache-control'),
        xContentTypeOptions: beforeContent.headers.get('x-content-type-options'),
        files: filesBefore.files,
        frames: filesBefore.frames,
        dbState: dbStateBefore
      },
      after: {
        contentStatus: afterContent.status,
        contentCode: afterContent.body?.error.code,
        snapshotStatus: afterSnapshot.status,
        snapshotCode: afterSnapshot.body?.error.code,
        dbState: dbStateAfter
      },
      cleanup: retentionGone
    };

    // 4) host_closed: akses langsung ditolak, job menghapus berkas/baris.
    const closedRoom = await createRoomDirect(base, 2, 'Life Close');
    const closedId = closedRoom.snapshot.room.id;
    const closedJoin = await joinRoomDirect(
      base,
      closedId,
      closedRoom.invite.code,
      'Life Close P'
    );
    await apiCall(base, 'POST', `/api/v1/rooms/${closedId}/ready`, {
      token: closedRoom.token,
      body: { ready: true }
    });
    await apiCall(base, 'POST', `/api/v1/rooms/${closedId}/ready`, {
      token: closedJoin.token,
      body: { ready: true }
    });
    await apiCall(base, 'POST', `/api/v1/rooms/${closedId}/start`, {
      token: closedRoom.token,
      body: {}
    });
    const closedUpload = await uploadFixtureFrame(
      base,
      closedId,
      closedRoom.token,
      'life-close-key-0001',
      'valid-1.png'
    );
    expect(closedUpload.status, closedUpload.raw).toBe(201);
    const closedDelete = await apiCall<RoomSnapshotDto>(
      base,
      'DELETE',
      `/api/v1/rooms/${closedId}`,
      { token: closedRoom.token }
    );
    expect(closedDelete.status).toBe(200);
    expect(closedDelete.body?.room.state).toBe('closed');
    expect(closedDelete.body?.room.close_reason).toBe('host_closed');
    const closedGet = await apiCall<{ error: { code: string } }>(
      base,
      'GET',
      `/api/v1/rooms/${closedId}`,
      { token: closedRoom.token }
    );
    const closedContent = await apiCall<{ error: { code: string } }>(
      base,
      'GET',
      `/api/v1/rooms/${closedId}/frames/${closedUpload.body!.frame.id}/content`,
      { token: closedRoom.token }
    );
    expect(closedGet.status).toBe(410);
    expect(closedGet.body?.error.code).toBe('room_closed');
    expect(closedContent.status).toBe(410);
    expect(closedContent.body?.error.code).toBe('room_closed');
    const closedGone = await waitForGone(closedId);
    expect(closedGone.counts.rooms).toBe(0);
    expect(closedGone.counts.files).toBe(0);
    report.hostClosed = {
      deleteStatus: closedDelete.status,
      state: closedDelete.body?.room.state,
      closeReason: closedDelete.body?.room.close_reason,
      getStatus: closedGet.status,
      getCode: closedGet.body?.error.code,
      contentStatus: closedContent.status,
      contentCode: closedContent.body?.error.code,
      cleanup: closedGone
    };

    // 5) Berkas yatim lama dibersihkan, berkas baru dipertahankan grace period.
    const orphanDir = path.join(mediaDir, 'rooms', '55555555-5555-4555-8555-555555555555');
    fs.mkdirSync(orphanDir, { recursive: true });
    const oldOrphan = path.join(orphanDir, '66666666-6666-4666-8666-666666666666.jpg');
    const freshOrphan = path.join(orphanDir, '77777777-7777-4777-8777-777777777777.jpg');
    fs.writeFileSync(oldOrphan, 'sintetis');
    fs.writeFileSync(freshOrphan, 'sintetis');
    const oldTime = new Date(Date.now() - 5 * 60 * 1000);
    fs.utimesSync(oldOrphan, oldTime, oldTime);
    fs.utimesSync(orphanDir, oldTime, oldTime);
    const orphanStart = Date.now();
    while (Date.now() - orphanStart < 10_000 && fs.existsSync(oldOrphan)) {
      await sleep(100);
    }
    const oldRemoved = !fs.existsSync(oldOrphan);
    const freshKept = fs.existsSync(freshOrphan);
    expect(oldRemoved).toBe(true);
    expect(freshKept).toBe(true);
    report.orphan = {
      oldRemoved,
      freshKept,
      elapsedMs: Date.now() - orphanStart
    };
    report.pass = true;
    writeEvidenceJson('lifecycle.json', report);
  });
});
