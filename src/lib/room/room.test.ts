import { describe, expect, it, vi } from 'vitest';

import { builtinCatalog } from '../catalog/builtin';
import {
  createRoom,
  fetchFrameContent,
  joinRoom,
  patchSettings,
  uploadFrame
} from './api';
import {
  composeRoomStrip,
  roomExportFileName,
  roomFrameSequence
} from './composite';
import { buildEventsWebSocketUrl } from './connection';
import { RoomApiError } from './errors';
import {
  designsForCapacity,
  nextDesignAfterCapacityChange,
  resolveRoomLooks
} from './settings';
import {
  applyEvent,
  applySnapshot,
  createState,
  findSelf,
  framesInMemberOrder
} from './state';
import {
  clearRoomSession,
  loadRoomSession,
  saveRoomSession
} from './storage';
import {
  captureTriggered,
  computeClockOffset,
  maxPairwiseSpread,
  median,
  medianOffset,
  millisecondsUntil,
  remainingCountdownSeconds
} from './time';
import type {
  RoomFrame,
  RoomMember,
  RoomSettings,
  RoomSnapshot
} from './types';
import { createIdempotencyKey, isValidIdempotencyKey } from './upload';

function member(overrides: Partial<RoomMember> = {}): RoomMember {
  return {
    id: 'member-1',
    display_name: 'Tama',
    role: 'host',
    ready: false,
    connected: false,
    consent_current: true,
    ...overrides
  };
}

function frame(overrides: Partial<RoomFrame> = {}): RoomFrame {
  return {
    id: 'frame-1',
    participant_id: 'member-1',
    content_type: 'image/jpeg',
    width: 900,
    height: 1200,
    size_bytes: 1000,
    uploaded_at: '2026-12-16T16:31:00.000Z',
    ...overrides
  };
}

const settings: RoomSettings = {
  design_id: 'klasik-kertas',
  paper_id: 'kertas-putih',
  filter_id: 'asli',
  background_id: null,
  countdown_seconds: 5
};

function snapshot(): RoomSnapshot {
  return {
    schema_version: 1,
    room: {
      id: 'room-1',
      state: 'waiting',
      capacity: 2,
      invite_path: '/room/room-1#kode=ABCD2345',
      invite_code: 'ABCD2345',
      policy_version: '2026-12-16',
      settings: { ...settings },
      created_at: '2026-12-16T16:30:00.000Z',
      expires_at: '2026-12-16T17:00:00.000Z',
      start_at: null,
      capture_at: null,
      capture_deadline: null,
      result_ready_at: null,
      media_delete_at: null,
      closed_at: null,
      close_reason: null,
      seq: 1,
      server_time_ms: 1000
    },
    members: [member()],
    frames: []
  };
}

describe('state reducer room', () => {
  it('mengganti state dengan snapshot dan menyinkronkan lastSeq', () => {
    const initial = createState(snapshot());
    const nextSnapshot = snapshot();
    nextSnapshot.room.seq = 5;
    nextSnapshot.members.push(
      member({ id: 'member-2', display_name: 'Rani', role: 'participant' })
    );

    const next = applySnapshot(initial, nextSnapshot);

    expect(next.lastSeq).toBe(5);
    expect(next.snapshot.members).toHaveLength(2);
    expect(next.snapshot.room.seq).toBe(5);
  });

  it('mengabaikan event dengan seq <= lastSeq dan room lain', () => {
    const state = createState(snapshot());
    const updated = applyEvent(state, {
      type: 'settings.updated',
      seq: 1,
      room_id: 'room-1',
      server_time_ms: 5000,
      settings: { ...settings, countdown_seconds: 10 }
    });
    expect(updated).toBe(state);

    const otherRoom = applyEvent(state, {
      type: 'settings.updated',
      seq: 2,
      room_id: 'room-lain',
      server_time_ms: 5000,
      settings: { ...settings, countdown_seconds: 10 }
    });
    expect(otherRoom).toBe(state);
  });

  it('menerapkan event peserta, pengaturan, frame, phase, dan result.ready', () => {
    let state = createState(snapshot());
    state = applyEvent(state, {
      type: 'participant.joined',
      seq: 2,
      room_id: 'room-1',
      server_time_ms: 2000,
      member: member({
        id: 'member-2',
        display_name: 'Rani',
        role: 'participant'
      })
    });
    state = applyEvent(state, {
      type: 'participant.updated',
      seq: 3,
      room_id: 'room-1',
      server_time_ms: 3000,
      member: member({ ready: true })
    });
    state = applyEvent(state, {
      type: 'settings.updated',
      seq: 4,
      room_id: 'room-1',
      server_time_ms: 4000,
      settings: { ...settings, filter_id: 'hangat', countdown_seconds: 3 }
    });
    state = applyEvent(state, {
      type: 'frame.received',
      seq: 5,
      room_id: 'room-1',
      server_time_ms: 5000,
      frame: frame()
    });
    state = applyEvent(state, {
      type: 'room.state_changed',
      seq: 6,
      room_id: 'room-1',
      server_time_ms: 6000,
      state: 'capturing',
      start_at: '2026-12-16T16:31:00.000Z',
      capture_at: '2026-12-16T16:31:05.000Z',
      capture_deadline: '2026-12-16T16:31:35.000Z',
      result_ready_at: null,
      media_delete_at: null,
      closed_at: null,
      close_reason: null
    });
    state = applyEvent(state, {
      type: 'result.ready',
      seq: 9,
      room_id: 'room-1',
      server_time_ms: 9000,
      result_ready_at: '2026-12-16T16:31:10.000Z',
      media_delete_at: '2026-12-16T16:46:10.000Z'
    });

    expect(state.snapshot.members[1]?.display_name).toBe('Rani');
    expect(findSelf(state.snapshot, 'member-1')?.ready).toBe(true);
    expect(state.snapshot.room.settings.filter_id).toBe('hangat');
    expect(state.snapshot.frames).toHaveLength(1);
    expect(state.snapshot.room.state).toBe('capturing');
    expect(state.snapshot.room.capture_at).toBe('2026-12-16T16:31:05.000Z');
    expect(state.snapshot.room.media_delete_at).toBe(
      '2026-12-16T16:46:10.000Z'
    );
    expect(state.lastSeq).toBe(9);
  });

  it('mengganti frame peserta yang sama saat retake', () => {
    let state = createState(snapshot());
    state = applyEvent(state, {
      type: 'frame.received',
      seq: 2,
      room_id: 'room-1',
      server_time_ms: 2000,
      frame: frame({ id: 'frame-1' })
    });
    state = applyEvent(state, {
      type: 'frame.received',
      seq: 3,
      room_id: 'room-1',
      server_time_ms: 3000,
      frame: frame({ id: 'frame-2' })
    });
    expect(state.snapshot.frames).toHaveLength(1);
    expect(state.snapshot.frames[0]?.id).toBe('frame-2');
  });

  it('mengurutkan frame sesuai urutan anggota', () => {
    const snap = snapshot();
    snap.members.push(
      member({ id: 'member-2', display_name: 'Rani', role: 'participant' }),
      member({ id: 'member-3', display_name: 'Sari', role: 'participant' })
    );
    snap.frames = [
      frame({ id: 'f3', participant_id: 'member-3' }),
      frame({ id: 'f1', participant_id: 'member-1' }),
      frame({ id: 'f2', participant_id: 'member-2' })
    ];

    expect(framesInMemberOrder(snap).map((entry) => entry.id)).toEqual([
      'f1',
      'f2',
      'f3'
    ]);
  });
});

describe('sinkronisasi waktu room', () => {
  it('menghitung offset dari tengah waktu kirim/terima', () => {
    const sample = computeClockOffset(10_080, 10_000, 10_100);
    expect(sample.offsetMs).toBe(30);
    expect(sample.roundTripMs).toBe(100);
  });

  it('memakai median untuk sampel', () => {
    expect(median([10, 30, 20])).toBe(20);
    expect(median([10, 20, 30, 40])).toBe(25);
    expect(median([])).toBe(0);
    expect(
      medianOffset([
        { offsetMs: 100, roundTripMs: 10 },
        { offsetMs: 140, roundTripMs: 10 },
        { offsetMs: 120, roundTripMs: 10 }
      ])
    ).toBe(120);
  });

  it('menghitung sisa hitung mundur dan pemicu capture', () => {
    const captureAt = new Date(10_000).toISOString();
    expect(millisecondsUntil(captureAt, 0, 7_500)).toBe(2_500);
    expect(remainingCountdownSeconds(captureAt, 0, 7_500)).toBe(3);
    expect(captureTriggered(captureAt, 0, 9_999)).toBe(false);
    expect(captureTriggered(captureAt, 0, 10_000)).toBe(true);
    expect(millisecondsUntil(null, 0, 0)).toBeNull();
    expect(remainingCountdownSeconds('bukan-tanggal', 0, 0)).toBeNull();
  });

  it('menghitung sebaran pairwise', () => {
    expect(maxPairwiseSpread([100, 200, 320])).toBe(220);
    expect(maxPairwiseSpread([100])).toBe(0);
  });
});

describe('cookie sesi room di sessionStorage', () => {
  it('menyimpan, memuat, dan menghapus sesi per room', () => {
    const map = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
      removeItem: (key: string) => {
        map.delete(key);
      }
    };
    vi.stubGlobal('sessionStorage', fakeStorage);

    saveRoomSession('room-1', {
      token: 'rahasia',
      memberId: 'member-1',
      role: 'host'
    });
    expect(loadRoomSession('room-1')).toEqual({
      token: 'rahasia',
      memberId: 'member-1',
      role: 'host'
    });
    expect(loadRoomSession('room-2')).toBeNull();
    clearRoomSession('room-1');
    expect(loadRoomSession('room-1')).toBeNull();

    map.set('maybooth.room.rusak', '{"token":1}');
    expect(loadRoomSession('rusak')).toBeNull();
    map.set('maybooth.room.json', 'bukan json');
    expect(loadRoomSession('json')).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe('pengaturan room', () => {
  it('memfilter desain sesuai kapasitas', () => {
    const designs2 = designsForCapacity(builtinCatalog, 2);
    expect(designs2.length).toBeGreaterThanOrEqual(4);
    expect(designs2.every((design) => design.variants['2'])).toBe(true);

    const designs3 = designsForCapacity(builtinCatalog, 3);
    expect(designs3).toHaveLength(builtinCatalog.designs.length);
  });

  it('memilih desain pengganti yang mendukung kapasitas', () => {
    expect(
      nextDesignAfterCapacityChange(builtinCatalog, 2, 'garis-neon')
    ).toBe(designsForCapacity(builtinCatalog, 2)[0]?.id);
    expect(
      nextDesignAfterCapacityChange(builtinCatalog, 2, 'klasik-kertas')
    ).toBe('klasik-kertas');
  });

  it('menyelesaikan look room dengan fallback aman', () => {
    const looks = resolveRoomLooks(
      builtinCatalog,
      {
        ...settings,
        design_id: 'tidak-ada',
        paper_id: 'tidak-ada',
        filter_id: 'tidak-ada',
        background_id: 'latar-krem'
      },
      2
    );
    expect(looks.design.id).toBe('klasik-kertas');
    expect(looks.paper.id).toBe('kertas-putih');
    expect(looks.filter.id).toBe('asli');
    expect(looks.backdrop?.id).toBe('latar-krem');
  });
});

describe('kunci idempotensi dan nama berkas room', () => {
  it('membuat kunci valid 16–64 karakter', () => {
    const key = createIdempotencyKey();
    expect(isValidIdempotencyKey(key)).toBe(true);
    expect(createIdempotencyKey()).not.toBe(key);
  });

  it('memakai nama berkas PNG HD sesuai kapasitas', () => {
    expect(roomExportFileName(2)).toBe('maybooth-strip-2.png');
    expect(roomExportFileName(3)).toBe('maybooth-strip-3.png');
    expect(roomExportFileName(4)).toBe('maybooth-strip-4.png');
  });

  it('mengurutkan frame sesuai anggota dan menolak frame belum lengkap', () => {
    const snap = snapshot();
    snap.room.capacity = 2;
    snap.members = [
      member({ id: 'a' }),
      member({ id: 'b', role: 'participant' })
    ];
    snap.frames = [
      frame({ id: 'frame-b', participant_id: 'b' }),
      frame({ id: 'frame-a', participant_id: 'a' })
    ];
    expect(roomFrameSequence(snap).map((entry) => entry.id)).toEqual([
      'frame-a',
      'frame-b'
    ]);

    snap.frames.pop();
    expect(() => roomFrameSequence(snap)).toThrow(/belum lengkap/);
  });

  it('mengizinkan slot placeholder saat anggota lebih sedikit dari kapasitas', () => {
    const snap = snapshot();
    snap.room.capacity = 4;
    snap.members = [
      member({ id: 'a' }),
      member({ id: 'b', role: 'participant' })
    ];
    snap.frames = [
      frame({ id: 'frame-b', participant_id: 'b' }),
      frame({ id: 'frame-a', participant_id: 'a' })
    ];
    expect(roomFrameSequence(snap).map((entry) => entry.id)).toEqual([
      'frame-a',
      'frame-b'
    ]);

    snap.frames.pop();
    expect(() => roomFrameSequence(snap)).toThrow(/belum lengkap/);
  });

  it('menolak komposit bila frame belum lengkap', async () => {
    const snap = snapshot();
    await expect(
      composeRoomStrip({
        snapshot: snap,
        catalog: builtinCatalog,
        loadFrame: async () => new Blob(['x'], { type: 'image/jpeg' })
      })
    ).rejects.toThrow(/belum lengkap/);
  });
});

describe('klien API room', () => {
  it('mengirim create room JSON ketat dan mengurai respons', async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body).toEqual({
        capacity: 2,
        display_name: 'Tama',
        consent: { accepted: true, policy_version: '2026-12-16' }
      });
      expect(init?.method).toBe('POST');
      return new Response(
        JSON.stringify({
          snapshot: snapshot(),
          member: member(),
          token: 'token-host',
          invite: { path: '/room/room-1#kode=ABCD2345', code: 'ABCD2345' }
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    });
    const result = await createRoom(
      {
        capacity: 2,
        display_name: 'Tama',
        consent: { accepted: true, policy_version: '2026-12-16' }
      },
      { fetchImpl: fetchImpl as unknown as typeof fetch }
    );
    expect(result.token).toBe('token-host');
    expect(result.invite.code).toBe('ABCD2345');
  });

  it('mengurai galat terstruktur dengan fields dan Retry-After', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'validation_failed',
            message: 'Periksa kembali isianmu.',
            details: { fields: { display_name: 'too_short' } }
          }
        }),
        { status: 422, headers: { 'Retry-After': '12' } }
      )
    );
    await expect(
      joinRoom(
        'room-1',
        {
          code: 'ABCD2345',
          display_name: 'A',
          consent: { accepted: true, policy_version: '2026-12-16' }
        },
        { fetchImpl: fetchImpl as unknown as typeof fetch }
      )
    ).rejects.toMatchObject({
      code: 'validation_failed',
      status: 422,
      fields: { display_name: 'too_short' },
      retryAfter: 12
    });
  });

  it('memetakan kegagalan jaringan ke RoomApiError network', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('offline');
    });
    await expect(
      patchSettings(
        'room-1',
        'token',
        { countdown_seconds: 10 },
        { fetchImpl: fetchImpl as unknown as typeof fetch }
      )
    ).rejects.toMatchObject({ code: 'network', status: 0 });
  });

  it('mengunggah frame dengan Bearer, content-type, dan Idempotency-Key', async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer token');
      expect(headers['Content-Type']).toBe('image/jpeg');
      expect(headers['Idempotency-Key']).toBe('kunci-idempoten-123456');
      return new Response(
        JSON.stringify({
          frame: frame(),
          room_state: 'capturing',
          result_ready_at: null,
          media_delete_at: null,
          seq: 5,
          server_time_ms: 1000
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    });
    const result = await uploadFrame(
      'room-1',
      'token',
      new Blob(['jpeg'], { type: 'image/jpeg' }),
      'kunci-idempoten-123456',
      { fetchImpl: fetchImpl as unknown as typeof fetch }
    );
    expect(result.replay).toBe(false);
    expect(result.frame.id).toBe('frame-1');
  });

  it('mengambil byte frame dengan Bearer tanpa token di URL', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(
        '/api/v1/rooms/room-1/frames/frame-1/content'
      );
      expect(String(input)).not.toContain('token');
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer token');
      return new Response(new Blob(['abc'], { type: 'image/jpeg' }), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' }
      });
    });
    const blob = await fetchFrameContent('room-1', 'frame-1', 'token', {
      fetchImpl: fetchImpl as unknown as typeof fetch
    });
    expect(blob.type).toBe('image/jpeg');
    expect(blob.size).toBe(3);
  });

  it('menolak galat media terstruktur', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: 'media_expired', message: 'Media kedaluwarsa.', details: {} }
        }),
        { status: 410, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await expect(
      fetchFrameContent('room-1', 'frame-1', 'token', {
        fetchImpl: fetchImpl as unknown as typeof fetch
      })
    ).rejects.toBeInstanceOf(RoomApiError);
  });
});

describe('URL WebSocket room', () => {
  it('menggunakan wss/https dan tiket di query tanpa token', () => {
    const url = buildEventsWebSocketUrl(
      'room-1',
      'tiket sekali pakai',
      '',
      'https://maybooth.example/room/room-1#kode=ABCD2345'
    );
    expect(url).toBe(
      'wss://maybooth.example/api/v1/rooms/room-1/events?ticket=tiket%20sekali%20pakai'
    );
    expect(url).not.toContain('kode=');
  });

  it('mendukung http lokal', () => {
    expect(
      buildEventsWebSocketUrl(
        'room-1',
        'abc',
        'http://127.0.0.1:8080',
        'http://127.0.0.1:4173/'
      )
    ).toBe('ws://127.0.0.1:8080/api/v1/rooms/room-1/events?ticket=abc');
  });
});
