import type { Catalog } from './types';
import { validateCatalogResponse } from './validate';

export const CATALOG_TIMEOUT_MS = 3_000;

export interface LoadCatalogOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  baseUrl?: string;
}

/**
 * Memuat katalog dari API secara asinkron. Semua kegagalan jaringan, timeout,
 * status non-2xx, atau respons tidak sah menghasilkan `null` agar pemanggil
 * memakai katalog bawaan tanpa menghentikan alur.
 */
export async function loadCatalog(options: LoadCatalogOptions = {}): Promise<Catalog | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? CATALOG_TIMEOUT_MS;
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller?.abort();
        reject(new Error('catalog timeout'));
      }, timeoutMs);
    });

    const request = (async () => {
      const response = await fetchImpl(`${options.baseUrl ?? ''}/api/v1/catalog`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller?.signal
      });
      if (!response.ok) {
        return null;
      }
      const body: unknown = await response.json();
      return validateCatalogResponse(body);
    })();

    return await Promise.race([request, timeout]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
