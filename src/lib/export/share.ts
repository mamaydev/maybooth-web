const IN_APP_PATTERN = /Instagram|FBAN|FBAV|FB_IAB|TikTok|Line\/|MicroMessenger/i;

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP_PATTERN.test(userAgent);
}

export function canShareFile(file: File): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function createShareFile(blob: Blob, filename: string, type: string): File {
  return new File([blob], filename, { type });
}

const pendingDownloads = new Map<string, ReturnType<typeof setTimeout>>();

/** Mencabut object URL unduhan yang masih tertunda, mis. saat dialog ditutup. */
export function revokePendingDownloads(): void {
  for (const [url, timer] of pendingDownloads) {
    clearTimeout(timer);
    URL.revokeObjectURL(url);
  }
  pendingDownloads.clear();
}

/**
 * Memicu unduhan lewat anchor sementara. Mengembalikan `false` bila peramban
 * melempar saat klik (mis. di webview yang memblokir unduhan) dan memastikan
 * object URL selalu dicabut.
 */
export function triggerDownload(blob: Blob, filename: string): boolean {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  let triggered = false;
  try {
    anchor.click();
    triggered = true;
  } catch {
    triggered = false;
  } finally {
    anchor.remove();
    if (triggered) {
      const timer = setTimeout(() => {
        pendingDownloads.delete(url);
        URL.revokeObjectURL(url);
      }, 10_000);
      pendingDownloads.set(url, timer);
    } else {
      URL.revokeObjectURL(url);
    }
  }
  return triggered;
}
