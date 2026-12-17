import { RoomApiError } from './errors';
import type {
  CreateRoomInput,
  CreateRoomResponse,
  EventsTicketResponse,
  FrameUploadResponse,
  JoinRoomInput,
  JoinRoomResponse,
  RoomSettings,
  RoomSettingsPatch,
  RoomSnapshot
} from './types';

export const ROOM_API_TIMEOUT_MS = 10_000;
export const ROOM_UPLOAD_TIMEOUT_MS = 20_000;
export const ROOM_MEDIA_TIMEOUT_MS = 15_000;

export interface RoomApiOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

interface RequestOptions extends RoomApiOptions {
  method: string;
  path: string;
  token?: string;
  headers?: Record<string, string>;
  body?: BodyInit;
}

interface RawResponse {
  response: Response;
  text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFields(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value) || !isRecord(value.fields)) {
    return undefined;
  }
  const entries = Object.entries(value.fields).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string'
  );
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function parseRetryAfter(response: Response): number | undefined {
  const raw = response.headers.get('Retry-After');
  if (raw === null) {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.ceil(value);
}

async function toApiError(response: Response): Promise<RoomApiError> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const nested = isRecord(body) && isRecord(body.error) ? body.error : null;
  const code =
    nested && typeof nested.code === 'string' && nested.code.trim() !== ''
      ? nested.code
      : 'unexpected';
  const message =
    nested && typeof nested.message === 'string' ? nested.message : undefined;
  return new RoomApiError({
    code,
    status: response.status,
    message,
    fields: nested ? parseFields(nested.details) : undefined,
    retryAfter: parseRetryAfter(response)
  });
}

async function roomRequest(options: RequestOptions): Promise<RawResponse> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? ROOM_API_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onAbort = (): void => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {})
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const url = `${options.baseUrl ?? ''}${options.path}`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: options.method,
      headers,
      body: options.body,
      signal: controller.signal,
      cache: 'no-store'
    });
  } catch {
    throw new RoomApiError({
      code: 'network',
      status: 0,
      message: 'Koneksi room gagal.'
    });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }

  if (!response.ok) {
    throw await toApiError(response);
  }

  let text: string;
  try {
    text = await response.text();
  } catch {
    throw new RoomApiError({
      code: 'network',
      status: 0,
      message: 'Respons room tidak dapat dibaca.'
    });
  }
  return { response, text };
}

function parseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new RoomApiError({
      code: 'unexpected',
      status: 502,
      message: 'Respons room tidak valid.'
    });
  }
}

async function requestJson<T>(
  options: RequestOptions & { payload?: unknown }
): Promise<T> {
  const { payload, ...rest } = options;
  const headers = { ...(rest.headers ?? {}) };
  let body = rest.body;
  if (payload !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(payload);
  }
  const { text } = await roomRequest({ ...rest, headers, body });
  return parseJson<T>(text);
}

function roomPath(roomId: string, suffix = ''): string {
  return `/api/v1/rooms/${encodeURIComponent(roomId)}${suffix}`;
}

export function createRoom(
  input: CreateRoomInput,
  options: RoomApiOptions = {}
): Promise<CreateRoomResponse> {
  return requestJson<CreateRoomResponse>({
    ...options,
    method: 'POST',
    path: '/api/v1/rooms',
    payload: input
  });
}

export function joinRoom(
  roomId: string,
  input: JoinRoomInput,
  options: RoomApiOptions = {}
): Promise<JoinRoomResponse> {
  return requestJson<JoinRoomResponse>({
    ...options,
    method: 'POST',
    path: roomPath(roomId, '/join'),
    payload: input
  });
}

export function getRoom(
  roomId: string,
  token: string,
  options: RoomApiOptions = {}
): Promise<RoomSnapshot> {
  return requestJson<RoomSnapshot>({
    ...options,
    method: 'GET',
    path: roomPath(roomId),
    token
  });
}

export function postConsent(
  roomId: string,
  token: string,
  policyVersion: string,
  options: RoomApiOptions = {}
): Promise<RoomSnapshot> {
  return requestJson<RoomSnapshot>({
    ...options,
    method: 'POST',
    path: roomPath(roomId, '/consent'),
    token,
    payload: { accepted: true, policy_version: policyVersion }
  });
}

export function patchSettings(
  roomId: string,
  token: string,
  patch: RoomSettingsPatch,
  options: RoomApiOptions = {}
): Promise<RoomSnapshot> {
  return requestJson<RoomSnapshot>({
    ...options,
    method: 'PATCH',
    path: roomPath(roomId, '/settings'),
    token,
    payload: patch
  });
}

export function postReady(
  roomId: string,
  token: string,
  ready: boolean,
  options: RoomApiOptions = {}
): Promise<RoomSnapshot> {
  return requestJson<RoomSnapshot>({
    ...options,
    method: 'POST',
    path: roomPath(roomId, '/ready'),
    token,
    payload: { ready }
  });
}

export function postStart(
  roomId: string,
  token: string,
  options: RoomApiOptions = {}
): Promise<RoomSnapshot> {
  return requestJson<RoomSnapshot>({
    ...options,
    method: 'POST',
    path: roomPath(roomId, '/start'),
    token
  });
}

export interface UploadFrameResult extends FrameUploadResponse {
  replay: boolean;
}

export async function uploadFrame(
  roomId: string,
  token: string,
  blob: Blob,
  idempotencyKey: string,
  options: RoomApiOptions = {}
): Promise<UploadFrameResult> {
  const contentType = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const { response, text } = await roomRequest({
    ...options,
    method: 'POST',
    path: roomPath(roomId, '/frames'),
    token,
    timeoutMs: options.timeoutMs ?? ROOM_UPLOAD_TIMEOUT_MS,
    headers: {
      'Content-Type': contentType,
      'Idempotency-Key': idempotencyKey
    },
    body: blob
  });
  const body = parseJson<FrameUploadResponse>(text);
  return { ...body, replay: response.status === 200 };
}

export async function fetchFrameContent(
  roomId: string,
  frameId: string,
  token: string,
  options: RoomApiOptions = {}
): Promise<Blob> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? ROOM_MEDIA_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = (): void => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }
  }
  const url = `${options.baseUrl ?? ''}${roomPath(
    roomId,
    `/frames/${encodeURIComponent(frameId)}/content`
  )}`;
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'image/jpeg',
        Authorization: `Bearer ${token}`
      },
      signal: controller.signal,
      cache: 'no-store'
    });
    if (!response.ok) {
      throw await toApiError(response);
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new RoomApiError({
        code: 'media_unavailable',
        status: 503,
        message: 'Media room kosong.'
      });
    }
    return blob.type === 'image/jpeg'
      ? blob
      : new Blob([blob], { type: 'image/jpeg' });
  } catch (error) {
    if (error instanceof RoomApiError) {
      throw error;
    }
    throw new RoomApiError({
      code: 'network',
      status: 0,
      message: 'Media room gagal diunduh.'
    });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

export function issueEventsTicket(
  roomId: string,
  token: string,
  options: RoomApiOptions = {}
): Promise<EventsTicketResponse> {
  return requestJson<EventsTicketResponse>({
    ...options,
    method: 'POST',
    path: roomPath(roomId, '/events-ticket'),
    token,
    timeoutMs: options.timeoutMs ?? 5_000
  });
}

export function deleteRoom(
  roomId: string,
  token: string,
  options: RoomApiOptions = {}
): Promise<RoomSnapshot> {
  return requestJson<RoomSnapshot>({
    ...options,
    method: 'DELETE',
    path: roomPath(roomId),
    token
  });
}

export function settingsPatchFor(settings: RoomSettings): RoomSettingsPatch {
  return {
    design_id: settings.design_id,
    paper_id: settings.paper_id,
    filter_id: settings.filter_id,
    background_id: settings.background_id,
    countdown_seconds: settings.countdown_seconds
  };
}
