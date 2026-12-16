export class RoomApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fields?: Record<string, string>;
  readonly retryAfter?: number;

  constructor(options: {
    code: string;
    status: number;
    message?: string;
    fields?: Record<string, string>;
    retryAfter?: number;
  }) {
    super(options.message ?? options.code);
    this.name = 'RoomApiError';
    this.code = options.code;
    this.status = options.status;
    this.fields = options.fields;
    this.retryAfter = options.retryAfter;
  }
}

export function isRoomApiError(error: unknown): error is RoomApiError {
  return error instanceof RoomApiError;
}

export function roomErrorCode(error: unknown): string {
  if (isRoomApiError(error)) {
    return error.code;
  }
  return 'network';
}

export function isTerminalRoomCode(code: string): boolean {
  return (
    code === 'room_closed' ||
    code === 'room_expired' ||
    code === 'media_expired' ||
    code === 'room_not_found' ||
    code === 'invalid_credential'
  );
}

export function errorFields(error: unknown): Record<string, string> {
  if (isRoomApiError(error) && error.fields) {
    return error.fields;
  }
  return {};
}

export function errorRetryAfter(error: unknown): number | undefined {
  if (isRoomApiError(error)) {
    return error.retryAfter;
  }
  return undefined;
}
