export const ROOM_SCHEMA_VERSION = 1;
export const ROOM_POLICY_VERSION = '2026-12-16';
export const ROOM_RETENTION_MINUTES = 15;
export const ROOM_CAPACITIES = [2, 3, 4] as const;
export const ROOM_COUNTDOWNS = [3, 5, 10] as const;

export type RoomCapacity = (typeof ROOM_CAPACITIES)[number];
export type RoomCountdown = (typeof ROOM_COUNTDOWNS)[number];
export type RoomState =
  | 'waiting'
  | 'capturing'
  | 'result_available'
  | 'closed'
  | 'expired';
export type RoomRole = 'host' | 'participant';

export interface CreateRoomConsent {
  accepted: true;
  policy_version: string;
}

export interface RoomConsentInput {
  accepted: boolean;
  policy_version: string;
}

export interface CreateRoomInput {
  capacity: RoomCapacity;
  display_name: string;
  consent: CreateRoomConsent;
}

export interface JoinRoomInput {
  code: string;
  display_name: string;
  consent: CreateRoomConsent;
}

export interface RoomSettings {
  design_id: string;
  paper_id: string;
  filter_id: string;
  background_id: string | null;
  countdown_seconds: RoomCountdown;
}

export interface RoomSettingsPatch {
  design_id?: string;
  paper_id?: string;
  filter_id?: string;
  background_id?: string | null;
  countdown_seconds?: RoomCountdown;
}

export interface RoomInfo {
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
}

export interface RoomMember {
  id: string;
  display_name: string;
  role: RoomRole;
  ready: boolean;
  connected: boolean;
  consent_current: boolean;
}

export interface RoomFrame {
  id: string;
  participant_id: string;
  content_type: string;
  width: number;
  height: number;
  size_bytes: number;
  uploaded_at: string;
}

export interface RoomSnapshot {
  schema_version: number;
  room: RoomInfo;
  members: RoomMember[];
  frames: RoomFrame[];
}

export interface RoomInvite {
  path: string;
  code: string;
}

export interface CreateRoomResponse {
  snapshot: RoomSnapshot;
  member: RoomMember;
  token: string;
  invite: RoomInvite;
}

export interface JoinRoomResponse {
  snapshot: RoomSnapshot;
  member: RoomMember;
  token: string;
}

export interface FrameUploadResponse {
  frame: RoomFrame;
  room_state: RoomState;
  result_ready_at: string | null;
  media_delete_at: string | null;
  seq: number;
  server_time_ms: number;
}

export interface EventsTicketResponse {
  ticket: string;
  expires_at: string;
}

export interface RoomStateChangedEvent {
  type: 'room.state_changed';
  seq: number;
  room_id: string;
  server_time_ms: number;
  state: RoomState;
  start_at: string | null;
  capture_at: string | null;
  capture_deadline: string | null;
  result_ready_at: string | null;
  media_delete_at: string | null;
  closed_at: string | null;
  close_reason: string | null;
}

export interface ParticipantEvent {
  type: 'participant.joined' | 'participant.updated';
  seq: number;
  room_id: string;
  server_time_ms: number;
  member: RoomMember;
}

export interface SettingsUpdatedEvent {
  type: 'settings.updated';
  seq: number;
  room_id: string;
  server_time_ms: number;
  settings: RoomSettings;
}

export interface FrameReceivedEvent {
  type: 'frame.received';
  seq: number;
  room_id: string;
  server_time_ms: number;
  frame: RoomFrame;
}

export interface ResultReadyEvent {
  type: 'result.ready';
  seq: number;
  room_id: string;
  server_time_ms: number;
  result_ready_at: string | null;
  media_delete_at: string | null;
}

export interface SnapshotEvent {
  type: 'snapshot';
  seq: number;
  room_id: string;
  server_time_ms: number;
  snapshot: RoomSnapshot;
}

export interface TimeSyncReplyEvent {
  type: 'time_sync';
  id: string;
  client_time_ms: number;
  server_time_ms: number;
}

export type RoomEvent =
  | SnapshotEvent
  | RoomStateChangedEvent
  | ParticipantEvent
  | SettingsUpdatedEvent
  | FrameReceivedEvent
  | ResultReadyEvent;

export type RoomServerMessage = RoomEvent | TimeSyncReplyEvent;

export function isTerminalState(state: RoomState): boolean {
  return state === 'closed' || state === 'expired';
}
