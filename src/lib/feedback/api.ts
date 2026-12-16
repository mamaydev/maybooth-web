export const FEEDBACK_CATEGORIES = ['saran', 'bug', 'lainnya'] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_OPTIONAL_LENGTH = 200;
export const FEEDBACK_TIMEOUT_MS = 10_000;

export interface FeedbackValues {
  category: string;
  message: string;
  contact: string;
  mediaReference: string;
}

export interface FeedbackPayload {
  category: FeedbackCategory;
  message: string;
  contact?: string;
  media_reference?: string;
}

export interface FeedbackFieldErrors {
  category?: string;
  message?: string;
  contact?: string;
  mediaReference?: string;
}

export type FeedbackSubmission =
  | { ok: true; id: string; status: string }
  | {
      ok: false;
      code: string;
      fields?: Record<string, string>;
      retryAfter?: number;
      status?: number;
    };

export interface SubmitFeedbackOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  baseUrl?: string;
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

export function validateFeedbackValues(values: FeedbackValues): {
  payload: FeedbackPayload | null;
  errors: FeedbackFieldErrors;
} {
  const errors: FeedbackFieldErrors = {};

  const categoryValid =
    typeof values.category === 'string' &&
    (FEEDBACK_CATEGORIES as readonly string[]).includes(values.category);
  if (!categoryValid) {
    errors.category = values.category.trim() === '' ? 'required' : 'invalid_enum';
  }

  const rawMessage = values.message;
  let message = '';
  if (rawMessage.includes('\u0000')) {
    errors.message = 'invalid';
  } else {
    message = rawMessage.trim();
    if (message === '') {
      errors.message = 'required';
    } else if (codePointLength(message) > MAX_MESSAGE_LENGTH) {
      errors.message = 'too_long';
    }
  }

  const normalizeOptional = (
    raw: string,
    field: 'contact' | 'mediaReference'
  ): string | undefined => {
    if (raw.includes('\u0000')) {
      errors[field] = 'invalid';
      return undefined;
    }
    const trimmed = raw.trim();
    if (trimmed === '') {
      return undefined;
    }
    if (codePointLength(trimmed) > MAX_OPTIONAL_LENGTH) {
      errors[field] = 'too_long';
      return undefined;
    }
    return trimmed;
  };

  const contact = normalizeOptional(values.contact, 'contact');
  const mediaReference = normalizeOptional(values.mediaReference, 'mediaReference');

  if (Object.keys(errors).length > 0 || !categoryValid) {
    return { payload: null, errors };
  }

  const payload: FeedbackPayload = {
    category: values.category as FeedbackCategory,
    message
  };
  if (contact !== undefined) {
    payload.contact = contact;
  }
  if (mediaReference !== undefined) {
    payload.media_reference = mediaReference;
  }
  return { payload, errors };
}

export async function submitFeedback(
  payload: FeedbackPayload,
  options: SubmitFeedbackOptions = {}
): Promise<FeedbackSubmission> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? FEEDBACK_TIMEOUT_MS;
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller?.abort();
        reject(new Error('feedback timeout'));
      }, timeoutMs);
    });

    const request = (async (): Promise<FeedbackSubmission> => {
      const response = await fetchImpl(`${options.baseUrl ?? ''}/api/v1/feedback`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload),
        signal: controller?.signal
      });

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        // Respons bukan JSON; body tetap null agar dipetakan ke galat.
      }

      if (
        response.status === 201 &&
        isRecord(body) &&
        typeof body.id === 'string' &&
        body.status === 'received'
      ) {
        return { ok: true, id: body.id, status: body.status };
      }

      const error = isRecord(body) && isRecord(body.error) ? body.error : null;
      const code = error && typeof error.code === 'string' ? error.code : 'unexpected';
      const fields =
        error && isRecord(error.details) && isRecord(error.details.fields)
          ? Object.fromEntries(
              Object.entries(error.details.fields).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string'
              )
            )
          : undefined;
      const retryHeader = response.headers.get('Retry-After');
      const parsedRetry = retryHeader !== null ? Number(retryHeader) : NaN;
      return {
        ok: false,
        code,
        fields,
        retryAfter:
          Number.isFinite(parsedRetry) && parsedRetry > 0
            ? Math.ceil(parsedRetry)
            : undefined,
        status: response.status
      };
    })();

    return await Promise.race([request, timeout]);
  } catch {
    return { ok: false, code: 'network' };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
