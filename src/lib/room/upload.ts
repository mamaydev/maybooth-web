const KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

export function createIdempotencyKey(
  cryptoImpl: Pick<Crypto, 'getRandomValues'> | undefined = typeof crypto !==
  'undefined'
    ? crypto
    : undefined
): string {
  const bytes = new Uint8Array(18);
  if (cryptoImpl && typeof cryptoImpl.getRandomValues === 'function') {
    cryptoImpl.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function isValidIdempotencyKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}
