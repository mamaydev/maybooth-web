import type {
  BrowserContext,
  Route,
  WebSocketRoute
} from '@playwright/test';
import crypto from 'node:crypto';

/**
 * Server room tiruan di dalam proses uji untuk e2e CI tanpa backend.
 *
 * Meniru kontrak `docs/prd/api-contract.md` §4 secukupnya: REST room, tiket WS
 * sekali pakai, snapshot awal, event ber-seq, time_sync, unggah frame dengan
 * idempotensi, serta transisi state dan retensi. Semua konteks browser yang
 * memakai instance ini berbagi state yang sama sehingga alur multi-peserta
 * berjalan seperti server nyata.
 */

type Role = 'host' | 'participant';
type RoomState =
  | 'waiting'
  | 'capturing'
  | 'result_available'
  | 'closed'
  | 'expired';

interface MockMember {
  id: string;
  display_name: string;
  role: Role;
  ready: boolean;
  consent_current: boolean;
  token: string;
}

interface MockFrame {
  id: string;
  participant_id: string;
  content_type: string;
  width: number;
  height: number;
  size_bytes: number;
  uploaded_at: string;
  bytes: Buffer;
}

interface IdempotencyEntry {
  memberId: string;
  bodyHash: string;
  status: number;
  response: FrameUploadResponse;
}

interface RoomSettings {
  design_id: string;
  paper_id: string;
  filter_id: string;
  background_id: string | null;
  countdown_seconds: 3 | 5 | 10;
}

interface RoomSnapshot {
  schema_version: number;
  room: {
    id: string;
    state: RoomState;
    capacity: number;
    invite_path?: string;
    invite_code?: string;
    policy_version: string;
    settings: RoomSettings;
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
  members: Array<{
    id: string;
    display_name: string;
    role: Role;
    ready: boolean;
    connected: boolean;
    consent_current: boolean;
  }>;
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

interface FrameUploadResponse {
  frame: RoomSnapshot['frames'][number];
  room_state: RoomState;
  result_ready_at: string | null;
  media_delete_at: string | null;
  seq: number;
  server_time_ms: number;
}

interface SocketBinding {
  ws: WebSocketRoute;
  memberId: string;
  serverClosed: boolean;
}

interface MockRoom {
  id: string;
  state: RoomState;
  capacity: number;
  invite_code: string;
  policy_version: string;
  settings: RoomSettings;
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
  members: MockMember[];
  frames: MockFrame[];
  idempotency: Map<string, IdempotencyEntry>;
  sockets: Set<SocketBinding>;
  timers: Array<ReturnType<typeof setTimeout>>;
}

interface TicketEntry {
  roomId: string;
  memberId: string;
}

export interface RecordedRoomCall {
  method: string;
  path: string;
  url: string;
  authorization: string;
  origin: string;
  bodyMarker?: string;
  idempotencyKey?: string | null;
  status?: number;
}

export interface MockRoomOptions {
  captureWindowMs?: number;
  mediaTtlMs?: number;
  waitingTtlMs?: number;
  /** Hook untuk mensimulasikan kegagalan unggah berikutnya. */
  failNextUpload?: (context: {
    roomId: string;
    memberId: string;
    idempotencyKey: string;
  }) => 'unavailable' | 'none';
}

const POLICY_VERSION = '2026-12-16';
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function randomId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function randomToken(): string {
  return `mock-token-${crypto.randomBytes(18).toString('base64url')}`;
}

function randomCode(): string {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (const byte of bytes) {
    code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
  }
  return code;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function jpegSize(buffer: Buffer): { width: number; height: number } {
  // Cari marker SOF0/SOF2 pada JPEG; fallback 640x480 bila tidak terbaca.
  let offset = 2;
  if (buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1] ?? 0;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const length = buffer.readUInt16BE(offset + 2);
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7)
        };
      }
      offset += 2 + length;
    }
  }
  return { width: 640, height: 480 };
}

export class MockRoomServer {
  readonly rooms = new Map<string, MockRoom>();
  readonly tokens = new Map<string, { roomId: string; memberId: string }>();
  readonly tickets = new Map<string, TicketEntry>();
  readonly calls: RecordedRoomCall[] = [];
  readonly wsUrls: string[] = [];
  readonly uploadKeys: Array<{ roomId: string; memberId: string; key: string; status: number }> = [];
  private readonly options: MockRoomOptions;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(options: MockRoomOptions = {}) {
    this.options = options;
  }

  now(): number {
    return Date.now();
  }

  async install(context: BrowserContext): Promise<void> {
    await context.route('**/api/v1/rooms**', (route) => this.handleRoute(route));
    await context.routeWebSocket(
      /\/api\/v1\/rooms\/[^/]+\/events\?ticket=/,
      (ws) => this.handleWebSocket(ws)
    );
  }

  dispose(): void {
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers.clear();
    for (const room of this.rooms.values()) {
      for (const timer of room.timers) {
        clearTimeout(timer);
      }
      room.timers = [];
    }
  }

  getRoom(roomId: string): MockRoom | undefined {
    return this.rooms.get(roomId);
  }

  memberByRole(roomId: string, role: Role): MockMember | undefined {
    return this.rooms.get(roomId)?.members.find((entry) => entry.role === role);
  }

  tokenFor(roomId: string, role: Role): string | undefined {
    return this.memberByRole(roomId, role)?.token;
  }

  /** Mensimulasikan perubahan kebijakan: consent anggota tidak lagi berlaku. */
  expireConsent(roomId: string, memberId: string): void {
    const room = this.rooms.get(roomId);
    const member = room?.members.find((entry) => entry.id === memberId);
    if (!room || !member) {
      return;
    }
    member.consent_current = false;
    room.seq += 1;
    this.broadcast(room.id, this.participantEvent(room, member, 'participant.updated', room.seq));
  }

  /** Menandai room kedaluwarsa seperti reconcile job pembersihan. */
  expireRoom(roomId: string, reason = 'waiting_expired'): void {
    const room = this.rooms.get(roomId);
    if (!room) {
      return;
    }
    this.enterTerminal(room, 'expired', reason);
  }

  /** Memaksa seluruh socket room tertutup untuk menguji reconnect. */
  dropSockets(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) {
      return;
    }
    for (const binding of [...room.sockets]) {
      binding.serverClosed = true;
      room.sockets.delete(binding);
      void binding.ws.close({ code: 1012, reason: 'mock_restart' });
    }
  }

  private schedule(room: MockRoom, delayMs: number, fn: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      room.timers = room.timers.filter((entry) => entry !== timer);
      fn();
    }, Math.max(0, delayMs));
    timer.unref?.();
    this.timers.add(timer);
    room.timers.push(timer);
  }

  private handleRoute(route: Route): Promise<void> {
    return this.dispatch(route).catch((error) => {
      // Pastikan route tidak menggantung bila ada bug mock.
      return route
        .fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'unexpected', message: String(error), details: {} }
          })
        })
        .catch(() => undefined);
    });
  }

  private record(route: Route, status?: number, extra: Partial<RecordedRoomCall> = {}): void {
    const request = route.request();
    const url = request.url();
    let origin: string;
    try {
      origin = new URL(url).origin;
    } catch {
      origin = '';
    }
    let bodyMarker: string | undefined;
    const post = request.postDataBuffer();
    if (post && post.length > 0 && post.length <= 1024 * 1024) {
      const needle = 'S6_SYNTHETIC_MEDIA_MARKER';
      const index = post.indexOf(needle);
      if (index !== -1) {
        bodyMarker = post.subarray(index, index + needle.length + 12).toString('latin1');
      }
    }
    this.calls.push({
      method: request.method(),
      path: new URL(url).pathname,
      url,
      authorization: request.headers().authorization ?? '',
      origin,
      bodyMarker,
      idempotencyKey: request.headers()['idempotency-key'] ?? null,
      status,
      ...extra
    });
  }

  private fulfillJson(
    route: Route,
    status: number,
    body: unknown,
    headers: Record<string, string> = {}
  ): Promise<void> {
    this.record(route, status);
    return route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'no-store', ...headers },
      body: JSON.stringify(body)
    });
  }

  private fulfillError(
    route: Route,
    status: number,
    code: string,
    message = 'Permintaan room tidak dapat diproses.',
    details: Record<string, unknown> = {},
    headers: Record<string, string> = {}
  ): Promise<void> {
    return this.fulfillJson(
      route,
      status,
      { error: { code, message, details } },
      headers
    );
  }

  private async dispatch(route: Route): Promise<void> {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname;
    const now = this.now();

    if (path === '/api/v1/rooms' && method === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown> | null;
      const problem = this.validateEntry(body, true);
      if (problem) {
        return this.fulfillError(route, 422, 'validation_failed', 'Isian tidak valid.', {
          fields: problem
        });
      }
      const record = body as {
        capacity: number;
        display_name: string;
        consent: { accepted: boolean; policy_version: string };
      };
      const capacity = record.capacity;
      const roomId = randomId('room');
      let code = randomCode();
      while ([...this.rooms.values()].some((entry) => entry.invite_code === code)) {
        code = randomCode();
      }
      const hostId = randomId('member');
      const host: MockMember = {
        id: hostId,
        display_name: record.display_name.trim().normalize('NFC'),
        role: 'host',
        ready: false,
        consent_current: record.consent.policy_version === POLICY_VERSION,
        token: randomToken()
      };
      const room: MockRoom = {
        id: roomId,
        state: 'waiting',
        capacity,
        invite_code: code,
        policy_version: POLICY_VERSION,
        settings: {
          design_id: 'klasik-kertas',
          paper_id: 'kertas-putih',
          filter_id: 'asli',
          background_id: null,
          countdown_seconds: 5
        },
        created_at: iso(now),
        expires_at: iso(now + (this.options.waitingTtlMs ?? 30 * 60 * 1000)),
        start_at: null,
        capture_at: null,
        capture_deadline: null,
        result_ready_at: null,
        media_delete_at: null,
        closed_at: null,
        close_reason: null,
        seq: 1,
        members: [host],
        frames: [],
        idempotency: new Map(),
        sockets: new Set(),
        timers: []
      };
      this.rooms.set(roomId, room);
      this.tokens.set(host.token, { roomId, memberId: hostId });
      this.schedule(room, this.options.waitingTtlMs ?? 30 * 60 * 1000, () => {
        if (room.state === 'waiting') {
          this.enterTerminal(room, 'expired', 'waiting_expired');
        }
      });
      return this.fulfillJson(route, 201, {
        snapshot: this.snapshotFor(room, host),
        member: this.memberDto(room, host),
        token: host.token,
        invite: { path: `/room/${roomId}#kode=${code}`, code }
      });
    }

    const match = /^\/api\/v1\/rooms\/([^/]+)(?:\/(.*))?$/.exec(path);
    if (!match?.[1]) {
      return this.fulfillError(route, 404, 'room_not_found');
    }
    const roomId = decodeURIComponent(match[1]);
    const suffix = match[2] ?? '';
    const room = this.rooms.get(roomId);

    if (suffix === 'join' && method === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown> | null;
      const problem = this.validateEntry(body, false);
      if (problem) {
        return this.fulfillError(route, 422, 'validation_failed', 'Isian tidak valid.', {
          fields: problem
        });
      }
      if (!room) {
        return this.fulfillError(route, 404, 'room_not_found', 'Room tidak ditemukan.');
      }
      this.reconcile(room);
      const record = body as {
        code: string;
        display_name: string;
        consent: { accepted: boolean; policy_version: string };
      };
      if (record.code.trim().toUpperCase() !== room.invite_code) {
        return this.fulfillError(route, 403, 'invalid_join_code', 'Kode undangan salah.');
      }
      if (room.state === 'expired') {
        return this.fulfillError(route, 410, 'room_expired', 'Room sudah kedaluwarsa.');
      }
      if (room.state === 'closed') {
        return this.fulfillError(route, 410, 'room_closed', 'Room sudah ditutup.');
      }
      if (room.state !== 'waiting') {
        return this.fulfillError(route, 409, 'room_already_started', 'Room sudah dimulai.');
      }
      if (room.members.length >= room.capacity) {
        return this.fulfillError(route, 409, 'room_full', 'Room sudah penuh.');
      }
      const member: MockMember = {
        id: randomId('member'),
        display_name: record.display_name.trim().normalize('NFC'),
        role: 'participant',
        ready: false,
        consent_current: record.consent.policy_version === POLICY_VERSION,
        token: randomToken()
      };
      room.members.push(member);
      room.seq += 1;
      this.tokens.set(member.token, { roomId, memberId: member.id });
      this.broadcast(room.id, this.participantEvent(room, member, 'participant.joined', room.seq));
      return this.fulfillJson(route, 201, {
        snapshot: this.snapshotFor(room, member),
        member: this.memberDto(room, member),
        token: member.token
      });
    }

    // Semua endpoint lain membutuhkan Bearer anggota.
    const auth = this.authenticate(route, room, roomId);
    if (!auth) {
      return;
    }
    const { member } = auth;
    if (!room) {
      return this.fulfillError(route, 404, 'room_not_found');
    }
    this.reconcile(room);

    if (suffix === 'events-ticket' && method === 'POST') {
      if (this.terminalError(route, room)) {
        return;
      }
      const ticket = `ticket-${crypto.randomBytes(12).toString('base64url')}`;
      this.tickets.set(ticket, { roomId: room.id, memberId: member.id });
      return this.fulfillJson(route, 201, {
        ticket,
        expires_at: iso(now + 30_000)
      });
    }

    if (suffix === 'consent' && method === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown> | null;
      const consent = isRecord(body) && isRecord(body.consent) ? body.consent : body;
      if (
        !isRecord(consent) ||
        consent.accepted !== true ||
        typeof consent.policy_version !== 'string'
      ) {
        return this.fulfillError(route, 422, 'validation_failed', 'Persetujuan tidak valid.', {
          fields: { consent: 'invalid' }
        });
      }
      member.consent_current = consent.policy_version === POLICY_VERSION;
      room.seq += 1;
      this.broadcast(room.id, this.participantEvent(room, member, 'participant.updated', room.seq));
      return this.fulfillJson(route, 200, this.snapshotFor(room, member));
    }

    if (suffix === 'settings' && method === 'PATCH') {
      if (member.role !== 'host') {
        return this.fulfillError(route, 403, 'forbidden', 'Hanya pembuat room yang berhak.');
      }
      if (this.terminalError(route, room)) {
        return;
      }
      if (room.state !== 'waiting') {
        return this.fulfillError(route, 409, 'invalid_state');
      }
      const body = request.postDataJSON() as Record<string, unknown> | null;
      if (!isRecord(body)) {
        return this.fulfillError(route, 400, 'invalid_request');
      }
      const allowed = new Set([
        'design_id',
        'paper_id',
        'filter_id',
        'background_id',
        'countdown_seconds'
      ]);
      const fields: Record<string, string> = {};
      for (const key of Object.keys(body)) {
        if (!allowed.has(key)) {
          return this.fulfillError(route, 400, 'invalid_request');
        }
      }
      const next = { ...room.settings };
      for (const key of ['design_id', 'paper_id', 'filter_id'] as const) {
        if (key in body) {
          if (typeof body[key] !== 'string' || (body[key] as string).trim() === '') {
            fields[key] = 'invalid';
          } else {
            next[key] = body[key] as string;
          }
        }
      }
      if ('background_id' in body) {
        if (body.background_id === null) {
          next.background_id = null;
        } else if (typeof body.background_id === 'string' && body.background_id.trim() !== '') {
          next.background_id = body.background_id;
        } else {
          fields.background_id = 'invalid';
        }
      }
      if ('countdown_seconds' in body) {
        if (
          body.countdown_seconds === 3 ||
          body.countdown_seconds === 5 ||
          body.countdown_seconds === 10
        ) {
          next.countdown_seconds = body.countdown_seconds;
        } else {
          fields.countdown_seconds = 'invalid';
        }
      }
      if (Object.keys(fields).length > 0) {
        return this.fulfillError(route, 422, 'validation_failed', 'Pengaturan tidak valid.', {
          fields
        });
      }
      room.settings = next;
      room.seq += 1;
      this.broadcast(room.id, {
        type: 'settings.updated',
        seq: room.seq,
        room_id: room.id,
        server_time_ms: now,
        settings: { ...room.settings }
      });
      return this.fulfillJson(route, 200, this.snapshotFor(room, member));
    }

    if (suffix === 'ready' && method === 'POST') {
      if (this.terminalError(route, room)) {
        return;
      }
      if (room.state !== 'waiting') {
        return this.fulfillError(route, 409, 'invalid_state');
      }
      const body = request.postDataJSON() as Record<string, unknown> | null;
      if (!isRecord(body) || typeof body.ready !== 'boolean') {
        return this.fulfillError(route, 400, 'invalid_request');
      }
      if (member.ready !== body.ready) {
        member.ready = body.ready;
        room.seq += 1;
        this.broadcast(room.id, this.participantEvent(room, member, 'participant.updated', room.seq));
      }
      return this.fulfillJson(route, 200, this.snapshotFor(room, member));
    }

    if (suffix === 'start' && method === 'POST') {
      if (member.role !== 'host') {
        return this.fulfillError(route, 403, 'forbidden', 'Hanya pembuat room yang berhak.');
      }
      if (this.terminalError(route, room)) {
        return;
      }
      if (room.state === 'capturing' || room.state === 'result_available') {
        return this.fulfillJson(route, 200, this.snapshotFor(room, member));
      }
      if (room.state !== 'waiting') {
        return this.fulfillError(route, 409, 'invalid_state');
      }
      if (room.members.length < 2) {
        return this.fulfillError(route, 409, 'not_enough_participants');
      }
      if (room.members.some((entry) => !entry.ready)) {
        return this.fulfillError(route, 409, 'not_all_ready');
      }
      room.state = 'capturing';
      room.start_at = iso(now);
      room.capture_at = iso(now + room.settings.countdown_seconds * 1000);
      room.capture_deadline = iso(
        now + room.settings.countdown_seconds * 1000 + (this.options.captureWindowMs ?? 30_000)
      );
      room.seq += 1;
      this.broadcast(room.id, this.stateChangedEvent(room, room.seq));
      const deadlineMs = Date.parse(room.capture_deadline);
      this.schedule(room, deadlineMs - this.now() + 5, () => this.reconcile(room));
      return this.fulfillJson(route, 200, this.snapshotFor(room, member));
    }

    if (suffix === 'frames' && method === 'POST') {
      if (!member.consent_current) {
        return this.fulfillError(route, 403, 'consent_required');
      }
      if (room.state === 'closed' && room.close_reason === 'capture_incomplete') {
        return this.fulfillError(route, 409, 'capture_closed');
      }
      if (this.terminalError(route, room)) {
        return;
      }
      if (room.state !== 'capturing') {
        return this.fulfillError(route, 409, 'invalid_state');
      }
      if (room.capture_deadline && now >= Date.parse(room.capture_deadline)) {
        return this.fulfillError(route, 409, 'capture_closed');
      }
      const key = request.headers()['idempotency-key'] ?? '';
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) {
        return this.fulfillError(route, 400, 'invalid_request');
      }
      const bodyBuffer = request.postDataBuffer() ?? Buffer.alloc(0);
      const bodyHash = crypto.createHash('sha256').update(bodyBuffer).digest('hex');
      const idemKey = `${member.id}:${key}`;
      const existing = room.idempotency.get(idemKey);
      if (existing) {
        if (existing.bodyHash !== bodyHash) {
          return this.fulfillError(route, 409, 'idempotency_conflict');
        }
        this.uploadKeys.push({ roomId: room.id, memberId: member.id, key, status: 200 });
        return this.fulfillJson(route, 200, existing.response);
      }
      const fail = this.options.failNextUpload?.({
        roomId: room.id,
        memberId: member.id,
        idempotencyKey: key
      });
      if (fail === 'unavailable') {
        this.uploadKeys.push({ roomId: room.id, memberId: member.id, key, status: 503 });
        return this.fulfillError(route, 503, 'media_unavailable');
      }
      const contentType = request.headers()['content-type'] ?? 'image/jpeg';
      if (contentType !== 'image/jpeg' && contentType !== 'image/png') {
        return this.fulfillError(route, 415, 'unsupported_media_type');
      }
      const size = jpegSize(bodyBuffer);
      room.frames = room.frames.filter((frame) => frame.participant_id !== member.id);
      const frame: MockFrame = {
        id: randomId('frame'),
        participant_id: member.id,
        content_type: 'image/jpeg',
        width: size.width,
        height: size.height,
        size_bytes: bodyBuffer.length,
        uploaded_at: iso(now),
        bytes: bodyBuffer
      };
      room.frames.push(frame);
      const frameSeq = room.seq + 1;
      const completed = room.frames.length >= room.members.length;
      const response: FrameUploadResponse = {
        frame: this.frameDto(frame),
        room_state: 'capturing',
        result_ready_at: null,
        media_delete_at: null,
        seq: frameSeq,
        server_time_ms: now
      };
      room.seq = frameSeq;
      this.broadcast(room.id, {
        type: 'frame.received',
        seq: frameSeq,
        room_id: room.id,
        server_time_ms: now,
        frame: this.frameDto(frame)
      });
      if (completed) {
        room.state = 'result_available';
        room.result_ready_at = iso(now);
        room.media_delete_at = iso(now + (this.options.mediaTtlMs ?? 15 * 60 * 1000));
        const stateSeq = frameSeq + 1;
        const resultSeq = frameSeq + 2;
        room.seq = resultSeq;
        this.broadcast(room.id, this.stateChangedEvent(room, stateSeq));
        this.broadcast(room.id, {
          type: 'result.ready',
          seq: resultSeq,
          room_id: room.id,
          server_time_ms: now,
          result_ready_at: room.result_ready_at,
          media_delete_at: room.media_delete_at
        });
        response.room_state = 'result_available';
        response.result_ready_at = room.result_ready_at;
        response.media_delete_at = room.media_delete_at;
        response.seq = resultSeq;
        const ttl = this.options.mediaTtlMs ?? 15 * 60 * 1000;
        this.schedule(room, ttl + 5, () => this.reconcile(room));
      }
      room.idempotency.set(idemKey, {
        memberId: member.id,
        bodyHash,
        status: 201,
        response: clone(response)
      });
      this.uploadKeys.push({ roomId: room.id, memberId: member.id, key, status: 201 });
      return this.fulfillJson(route, 201, response);
    }

    const contentMatch = /^frames\/([^/]+)\/content$/.exec(suffix);
    if (contentMatch?.[1] && method === 'GET') {
      if (!member.consent_current) {
        return this.fulfillError(route, 403, 'consent_required');
      }
      if (room.state === 'expired' && room.close_reason === 'retention_elapsed') {
        return this.fulfillError(route, 410, 'media_expired');
      }
      if (this.terminalError(route, room)) {
        return;
      }
      if (room.state !== 'result_available') {
        return this.fulfillError(route, 409, 'invalid_state');
      }
      if (room.media_delete_at && now >= Date.parse(room.media_delete_at)) {
        return this.fulfillError(route, 410, 'media_expired');
      }
      const frame = room.frames.find((entry) => entry.id === contentMatch[1]);
      if (!frame) {
        return this.fulfillError(route, 404, 'frame_not_found');
      }
      this.record(route, 200);
      return route.fulfill({
        status: 200,
        contentType: 'image/jpeg',
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff'
        },
        body: frame.bytes
      });
    }

    if (suffix === '' && method === 'GET') {
      if (this.terminalError(route, room)) {
        return;
      }
      return this.fulfillJson(route, 200, this.snapshotFor(room, member));
    }

    if (suffix === '' && method === 'DELETE') {
      if (member.role !== 'host') {
        return this.fulfillError(route, 403, 'forbidden', 'Hanya pembuat room yang berhak.');
      }
      if (room.state === 'closed') {
        return this.fulfillJson(route, 200, this.snapshotFor(room, member));
      }
      if (room.state === 'expired') {
        return this.fulfillError(route, 410, 'room_expired');
      }
      this.enterTerminal(room, 'closed', 'host_closed');
      return this.fulfillJson(route, 200, this.snapshotFor(room, member));
    }

    return this.fulfillError(route, 404, 'room_not_found');
  }

  private validateEntry(
    body: Record<string, unknown> | null,
    create: boolean
  ): Record<string, string> | null {
    if (!isRecord(body)) {
      return { _: 'invalid' };
    }
    const fields: Record<string, string> = {};
    if (create) {
      if (
        typeof body.capacity !== 'number' ||
        ![2, 3, 4].includes(body.capacity)
      ) {
        fields.capacity = 'invalid';
      }
    } else if (typeof body.code !== 'string' || body.code.trim() === '') {
      fields.code = 'required';
    }
    const name = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    const length = Array.from(name).length;
    if (length === 0) {
      fields.display_name = 'required';
    } else if (length < 2) {
      fields.display_name = 'too_short';
    } else if (length > 24) {
      fields.display_name = 'too_long';
    }
    const consent = body.consent;
    if (
      !isRecord(consent) ||
      consent.accepted !== true ||
      typeof consent.policy_version !== 'string'
    ) {
      fields.consent = 'invalid';
    }
    return Object.keys(fields).length > 0 ? fields : null;
  }

  private authenticate(
    route: Route,
    room: MockRoom | undefined,
    roomId: string
  ): { member: MockMember } | null {
    const header = route.request().headers().authorization ?? '';
    const match = /^Bearer\s+(.+)$/.exec(header);
    if (!match?.[1]) {
      void this.fulfillError(route, 401, 'invalid_credential');
      return null;
    }
    const entry = this.tokens.get(match[1]);
    if (!entry) {
      void this.fulfillError(route, 401, 'invalid_credential');
      return null;
    }
    if (entry.roomId !== roomId) {
      void this.fulfillError(route, 403, 'forbidden');
      return null;
    }
    if (!room) {
      void this.fulfillError(route, 404, 'room_not_found');
      return null;
    }
    const member = room.members.find((item) => item.id === entry.memberId);
    if (!member) {
      void this.fulfillError(route, 401, 'invalid_credential');
      return null;
    }
    return { member };
  }

  private reconcile(room: MockRoom): void {
    const now = this.now();
    if (room.state === 'waiting' && now >= Date.parse(room.expires_at)) {
      this.enterTerminal(room, 'expired', 'waiting_expired');
      return;
    }
    if (
      room.state === 'capturing' &&
      room.capture_deadline &&
      now >= Date.parse(room.capture_deadline)
    ) {
      this.enterTerminal(room, 'closed', 'capture_incomplete');
      return;
    }
    if (
      room.state === 'result_available' &&
      room.media_delete_at &&
      now >= Date.parse(room.media_delete_at)
    ) {
      this.enterTerminal(room, 'expired', 'retention_elapsed');
    }
  }

  private enterTerminal(
    room: MockRoom,
    state: 'closed' | 'expired',
    reason: string
  ): void {
    if (room.state === 'closed' || room.state === 'expired') {
      return;
    }
    const now = this.now();
    room.state = state;
    room.close_reason = reason;
    room.closed_at = iso(now);
    if (state === 'closed') {
      room.media_delete_at = iso(now);
    }
    room.seq += 1;
    this.broadcast(room.id, this.stateChangedEvent(room, room.seq));
    for (const binding of [...room.sockets]) {
      binding.serverClosed = true;
      room.sockets.delete(binding);
      void binding.ws.close({ code: 1000, reason: 'room_terminal' });
    }
    for (const timer of room.timers) {
      clearTimeout(timer);
      this.timers.delete(timer);
    }
    room.timers = [];
  }

  private terminalError(route: Route, room: MockRoom): boolean {
    if (room.state === 'expired') {
      void this.fulfillError(route, 410, 'room_expired', 'Room sudah kedaluwarsa.');
      return true;
    }
    if (room.state === 'closed') {
      void this.fulfillError(route, 410, 'room_closed', 'Room sudah ditutup.');
      return true;
    }
    return false;
  }

  private memberDto(room: MockRoom, member: MockMember) {
    const connected = [...room.sockets].some(
      (binding) => binding.memberId === member.id
    );
    return {
      id: member.id,
      display_name: member.display_name,
      role: member.role,
      ready: member.ready,
      connected,
      consent_current: member.consent_current
    };
  }

  private frameDto(frame: MockFrame) {
    return {
      id: frame.id,
      participant_id: frame.participant_id,
      content_type: frame.content_type,
      width: frame.width,
      height: frame.height,
      size_bytes: frame.size_bytes,
      uploaded_at: frame.uploaded_at
    };
  }

  private snapshotFor(room: MockRoom, viewer: MockMember): RoomSnapshot {
    const now = this.now();
    return {
      schema_version: 1,
      room: {
        id: room.id,
        state: room.state,
        capacity: room.capacity,
        ...(viewer.role === 'host'
          ? {
              invite_path: `/room/${room.id}#kode=${room.invite_code}`,
              invite_code: room.invite_code
            }
          : {}),
        policy_version: room.policy_version,
        settings: { ...room.settings },
        created_at: room.created_at,
        expires_at: room.expires_at,
        start_at: room.start_at,
        capture_at: room.capture_at,
        capture_deadline: room.capture_deadline,
        result_ready_at: room.result_ready_at,
        media_delete_at: room.media_delete_at,
        closed_at: room.closed_at,
        close_reason: room.close_reason,
        seq: room.seq,
        server_time_ms: now
      },
      members: room.members.map((entry) => this.memberDto(room, entry)),
      frames: room.frames.map((entry) => this.frameDto(entry))
    };
  }

  private participantEvent(
    room: MockRoom,
    member: MockMember,
    type: 'participant.joined' | 'participant.updated',
    seq: number
  ) {
    return {
      type,
      seq,
      room_id: room.id,
      server_time_ms: this.now(),
      member: this.memberDto(room, member)
    };
  }

  private stateChangedEvent(room: MockRoom, seq: number) {
    return {
      type: 'room.state_changed',
      seq,
      room_id: room.id,
      server_time_ms: this.now(),
      state: room.state,
      start_at: room.start_at,
      capture_at: room.capture_at,
      capture_deadline: room.capture_deadline,
      result_ready_at: room.result_ready_at,
      media_delete_at: room.media_delete_at,
      closed_at: room.closed_at,
      close_reason: room.close_reason
    };
  }

  private broadcast(roomId: string, payload: unknown): void {
    const room = this.rooms.get(roomId);
    if (!room) {
      return;
    }
    const data = JSON.stringify(payload);
    for (const binding of [...room.sockets]) {
      if (binding.serverClosed) {
        continue;
      }
      try {
        binding.ws.send(data);
      } catch {
        // Socket sudah tertutup.
      }
    }
  }

  private handleWebSocket(ws: WebSocketRoute): void {
    const rawUrl = ws.url();
    this.wsUrls.push(rawUrl);
    let roomId: string;
    let ticket = '';
    try {
      const parsed = new URL(rawUrl);
      const match = /^\/api\/v1\/rooms\/([^/]+)\/events$/.exec(parsed.pathname);
      roomId = match?.[1] ? decodeURIComponent(match[1]) : '';
      ticket = parsed.searchParams.get('ticket') ?? '';
    } catch {
      roomId = '';
    }
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    const room = this.rooms.get(roomId);
    const member = room?.members.find((item) => item.id === entry?.memberId);
    if (!entry || entry.roomId !== roomId || !room || !member) {
      void ws.close({ code: 1008, reason: 'invalid_credential' });
      return;
    }
    if (room.state === 'closed' || room.state === 'expired') {
      void ws.close({ code: 1008, reason: 'room_terminal' });
      return;
    }
    const binding: SocketBinding = {
      ws,
      memberId: member.id,
      serverClosed: false
    };
    room.sockets.add(binding);
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') {
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }
      if (
        isRecord(parsed) &&
        parsed.type === 'time_sync' &&
        typeof parsed.id === 'string' &&
        typeof parsed.client_time_ms === 'number'
      ) {
        const reply = JSON.stringify({
          type: 'time_sync',
          id: parsed.id,
          client_time_ms: parsed.client_time_ms,
          server_time_ms: this.now()
        });
        try {
          ws.send(reply);
        } catch {
          // Abaikan.
        }
      }
    });
    ws.onClose(() => {
      room.sockets.delete(binding);
      if (binding.serverClosed) {
        return;
      }
      if (room.state === 'closed' || room.state === 'expired') {
        return;
      }
      room.seq += 1;
      this.broadcast(room.id, this.participantEvent(room, member, 'participant.updated', room.seq));
    });
    const now = this.now();
    const snapshotEvent = {
      type: 'snapshot',
      seq: room.seq,
      room_id: room.id,
      server_time_ms: now,
      snapshot: this.snapshotFor(room, member)
    };
    ws.send(JSON.stringify(snapshotEvent));
    room.seq += 1;
    this.broadcast(room.id, this.participantEvent(room, member, 'participant.updated', room.seq));
  }
}
