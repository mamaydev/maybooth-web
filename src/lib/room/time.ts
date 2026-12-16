/**
 * Sinkronisasi jam room memakai protokol `time_sync` WebSocket.
 *
 * Offset dihitung dari tengah waktu kirim/terima klien:
 * `offset = server_time_ms - (client_send_ms + client_receive_ms) / 2`.
 * Tiga sampel pertama diringkas dengan median agar satu sampel jitter tidak
 * menggeser hitung mundur.
 */

export const TIME_SYNC_SAMPLES = 3;
export const TIME_SYNC_SAMPLE_DELAY_MS = 60;

export interface ClockSample {
  offsetMs: number;
  roundTripMs: number;
}

export function computeClockOffset(
  serverTimeMs: number,
  clientSendMs: number,
  clientReceiveMs: number
): ClockSample {
  const offsetMs = serverTimeMs - (clientSendMs + clientReceiveMs) / 2;
  return {
    offsetMs,
    roundTripMs: Math.max(0, clientReceiveMs - clientSendMs)
  };
}

export function median(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0;
  }
  const left = sorted[middle - 1] ?? 0;
  const right = sorted[middle] ?? 0;
  return (left + right) / 2;
}

export function medianOffset(samples: readonly ClockSample[]): number {
  return median(samples.map((sample) => sample.offsetMs));
}

export function serverNow(
  offsetMs: number,
  clientNowMs: number = Date.now()
): number {
  return clientNowMs + offsetMs;
}

export function millisecondsUntil(
  targetIso: string | null,
  offsetMs: number,
  clientNowMs: number = Date.now()
): number | null {
  if (!targetIso) {
    return null;
  }
  const target = Date.parse(targetIso);
  if (!Number.isFinite(target)) {
    return null;
  }
  return target - serverNow(offsetMs, clientNowMs);
}

export function remainingCountdownSeconds(
  captureAtIso: string | null,
  offsetMs: number,
  clientNowMs: number = Date.now()
): number | null {
  const remaining = millisecondsUntil(captureAtIso, offsetMs, clientNowMs);
  if (remaining === null) {
    return null;
  }
  return Math.max(0, Math.ceil(remaining / 1000));
}

export function captureTriggered(
  captureAtIso: string | null,
  offsetMs: number,
  clientNowMs: number = Date.now()
): boolean {
  const remaining = millisecondsUntil(captureAtIso, offsetMs, clientNowMs);
  return remaining !== null && remaining <= 0;
}

export function deadlinePassed(
  deadlineIso: string | null,
  offsetMs: number,
  clientNowMs: number = Date.now()
): boolean {
  const remaining = millisecondsUntil(deadlineIso, offsetMs, clientNowMs);
  return remaining !== null && remaining <= 0;
}

/** Menghitung selisih pairwise maksimum dari sekumpulan waktu (ms). */
export function maxPairwiseSpread(values: readonly number[]): number {
  if (values.length < 2) {
    return 0;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  return max - min;
}
