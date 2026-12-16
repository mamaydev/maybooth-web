export function createAbortError(): DOMException {
  return new DOMException('Ekspor dibatalkan.', 'AbortError');
}

export function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  return (error as { name?: unknown }).name === 'AbortError';
}
