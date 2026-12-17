import {
  isTerminalState,
  type RoomEvent,
  type RoomFrame,
  type RoomMember,
  type RoomServerMessage,
  type RoomSettings,
  type RoomSnapshot
} from './types';

export interface RoomClientState {
  snapshot: RoomSnapshot;
  lastSeq: number;
}

export function createState(snapshot: RoomSnapshot): RoomClientState {
  return {
    snapshot: cloneSnapshot(snapshot),
    lastSeq: snapshot.room.seq
  };
}

function cloneSnapshot(snapshot: RoomSnapshot): RoomSnapshot {
  return {
    ...snapshot,
    room: {
      ...snapshot.room,
      settings: { ...snapshot.room.settings }
    },
    members: snapshot.members.map((member) => ({ ...member })),
    frames: snapshot.frames.map((frame) => ({ ...frame }))
  };
}

function upsertMember(
  members: readonly RoomMember[],
  member: RoomMember
): RoomMember[] {
  const index = members.findIndex((entry) => entry.id === member.id);
  if (index === -1) {
    return [...members, { ...member }];
  }
  const next = [...members];
  next[index] = { ...member };
  return next;
}

function upsertFrame(
  frames: readonly RoomFrame[],
  frame: RoomFrame
): RoomFrame[] {
  const byId = frames.findIndex((entry) => entry.id === frame.id);
  if (byId !== -1) {
    const next = [...frames];
    next[byId] = { ...frame };
    return next;
  }
  const byParticipant = frames.findIndex(
    (entry) => entry.participant_id === frame.participant_id
  );
  if (byParticipant !== -1) {
    const next = [...frames];
    next[byParticipant] = { ...frame };
    return next;
  }
  return [...frames, { ...frame }];
}

function touchRoom(
  snapshot: RoomSnapshot,
  seq: number,
  serverTimeMs: number
): void {
  snapshot.room.seq = Math.max(snapshot.room.seq, seq);
  snapshot.room.server_time_ms = serverTimeMs;
}

/**
 * Mengganti seluruh state lokal dengan snapshot terbaru. Snapshot selalu
 * diterima, termasuk saat reconnect, dan `lastSeq` mengikuti `seq` snapshot.
 */
export function applySnapshot(
  _state: RoomClientState | null,
  snapshot: RoomSnapshot
): RoomClientState {
  return createState(snapshot);
}

/**
 * Menerapkan satu event WebSocket. Event dengan `seq <= lastSeq` diabaikan
 * agar duplikat/retry tidak mengubah state. `time_sync` bukan event state.
 */
export function applyEvent(
  state: RoomClientState,
  message: RoomServerMessage | RoomEvent
): RoomClientState {
  if (message.type === 'time_sync') {
    return state;
  }
  if (message.type === 'snapshot') {
    return applySnapshot(state, message.snapshot);
  }
  if (message.room_id !== state.snapshot.room.id) {
    return state;
  }
  if (message.seq <= state.lastSeq) {
    return state;
  }

  const snapshot = cloneSnapshot(state.snapshot);
  let next: RoomClientState;

  switch (message.type) {
    case 'participant.joined':
    case 'participant.updated':
      snapshot.members = upsertMember(snapshot.members, message.member);
      touchRoom(snapshot, message.seq, message.server_time_ms);
      next = { snapshot, lastSeq: message.seq };
      break;
    case 'settings.updated': {
      const settings: RoomSettings = { ...message.settings };
      snapshot.room.settings = settings;
      touchRoom(snapshot, message.seq, message.server_time_ms);
      next = { snapshot, lastSeq: message.seq };
      break;
    }
    case 'room.state_changed':
      snapshot.room.state = message.state;
      snapshot.room.start_at = message.start_at;
      snapshot.room.capture_at = message.capture_at;
      snapshot.room.capture_deadline = message.capture_deadline;
      snapshot.room.result_ready_at = message.result_ready_at;
      snapshot.room.media_delete_at = message.media_delete_at;
      snapshot.room.closed_at = message.closed_at;
      snapshot.room.close_reason = message.close_reason;
      touchRoom(snapshot, message.seq, message.server_time_ms);
      next = { snapshot, lastSeq: message.seq };
      break;
    case 'frame.received':
      snapshot.frames = upsertFrame(snapshot.frames, message.frame);
      touchRoom(snapshot, message.seq, message.server_time_ms);
      next = { snapshot, lastSeq: message.seq };
      break;
    case 'result.ready':
      snapshot.room.result_ready_at = message.result_ready_at;
      snapshot.room.media_delete_at = message.media_delete_at;
      touchRoom(snapshot, message.seq, message.server_time_ms);
      next = { snapshot, lastSeq: message.seq };
      break;
    default:
      return state;
  }
  return next;
}

export function findSelf(
  snapshot: RoomSnapshot,
  memberId: string | null
): RoomMember | undefined {
  if (!memberId) {
    return undefined;
  }
  return snapshot.members.find((member) => member.id === memberId);
}

export function isRoomTerminal(snapshot: RoomSnapshot): boolean {
  return isTerminalState(snapshot.room.state);
}

export function framesInMemberOrder(snapshot: RoomSnapshot): RoomFrame[] {
  const framesByMember = new Map<string, RoomFrame>();
  for (const frame of snapshot.frames) {
    framesByMember.set(frame.participant_id, frame);
  }
  const ordered: RoomFrame[] = [];
  const seen = new Set<string>();
  for (const member of snapshot.members) {
    const frame = framesByMember.get(member.id);
    if (frame) {
      ordered.push(frame);
      seen.add(frame.id);
    }
  }
  for (const frame of snapshot.frames) {
    if (!seen.has(frame.id)) {
      ordered.push(frame);
    }
  }
  return ordered;
}
