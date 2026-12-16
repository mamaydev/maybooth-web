import type { RoomRole } from './types';

export interface StoredRoomSession {
  token: string;
  memberId: string;
  role: RoomRole;
}

const KEY_PREFIX = 'maybooth.room.';

function keyFor(roomId: string): string {
  return `${KEY_PREFIX}${roomId}`;
}

function storageAvailable(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') {
      return null;
    }
    return sessionStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function saveRoomSession(roomId: string, session: StoredRoomSession): void {
  const store = storageAvailable();
  if (!store) {
    return;
  }
  try {
    store.setItem(keyFor(roomId), JSON.stringify(session));
  } catch {
    // Penyimpanan tab dapat diblokir; sesi tetap berjalan di memori.
  }
}

export function loadRoomSession(roomId: string): StoredRoomSession | null {
  const store = storageAvailable();
  if (!store) {
    return null;
  }
  try {
    const raw = store.getItem(keyFor(roomId));
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return null;
    }
    const token = parsed.token;
    const memberId = parsed.memberId;
    const role = parsed.role;
    if (
      typeof token !== 'string' ||
      token.length === 0 ||
      typeof memberId !== 'string' ||
      memberId.length === 0 ||
      (role !== 'host' && role !== 'participant')
    ) {
      return null;
    }
    return { token, memberId, role };
  } catch {
    return null;
  }
}

export function clearRoomSession(roomId: string): void {
  const store = storageAvailable();
  if (!store) {
    return;
  }
  try {
    store.removeItem(keyFor(roomId));
  } catch {
    // Abaikan kegagalan penyimpanan tab.
  }
}
