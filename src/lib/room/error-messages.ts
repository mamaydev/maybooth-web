import { copy } from '../copy/id';
import { errorFields, errorRetryAfter, isRoomApiError } from './errors';

export interface DescribedRoomError {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

export function describeRoomError(error: unknown): DescribedRoomError {
  if (!isRoomApiError(error)) {
    return { code: 'network', message: copy.roomNetworkError };
  }
  const code = error.code;
  const fields = errorFields(error);
  const message = (() => {
    switch (code) {
      case 'network':
        return copy.roomNetworkError;
      case 'room_full':
        return copy.roomFull;
      case 'room_already_started':
        return copy.roomAlreadyStarted;
      case 'room_expired':
        return copy.roomExpired;
      case 'room_closed':
        return copy.roomClosed;
      case 'invalid_join_code':
        return copy.roomInvalidJoinCode;
      case 'room_not_found':
        return copy.roomNotFound;
      case 'invalid_credential':
        return copy.roomInvalidCredential;
      case 'forbidden':
        return copy.roomForbidden;
      case 'not_enough_participants':
        return copy.roomNotEnough;
      case 'not_all_ready':
        return copy.roomNotAllReady;
      case 'invalid_state':
        return copy.roomInvalidState;
      case 'capture_closed':
        return copy.roomCaptureClosed;
      case 'consent_required':
        return copy.roomConsentRequiredError;
      case 'media_expired':
        return copy.roomMediaExpired;
      case 'rate_limited':
        return copy.roomRateLimited(errorRetryAfter(error) ?? 60);
      case 'room_unavailable':
      case 'media_unavailable':
        return copy.roomUnavailable;
      case 'validation_failed':
        return copy.roomValidationSummary;
      case 'invalid_frame':
        return copy.roomCaptureFailed;
      default:
        return copy.roomGenericError;
    }
  })();
  return { code, message, fields };
}

export function roomNameError(code: string): string {
  switch (code) {
    case 'required':
      return copy.roomNameRequired;
    case 'too_short':
      return copy.roomNameTooShort;
    case 'too_long':
      return copy.roomNameTooLong;
    case 'blocked':
      return copy.roomNameBlocked;
    default:
      return copy.roomNameInvalid;
  }
}

export function validateRoomName(raw: string): string | null {
  if (raw.includes('\u0000')) {
    return 'invalid';
  }
  const normalized = raw.trim().normalize('NFC');
  if (normalized === '') {
    return 'required';
  }
  for (const character of normalized) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint < 32 || codePoint === 127) {
      return 'invalid';
    }
    if (codePoint >= 128 && codePoint <= 159) {
      return 'invalid';
    }
  }
  const length = Array.from(normalized).length;
  if (length < 2) {
    return 'too_short';
  }
  if (length > 24) {
    return 'too_long';
  }
  return null;
}
