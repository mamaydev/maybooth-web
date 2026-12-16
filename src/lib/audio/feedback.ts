/**
 * Umpan balik suara singkat untuk timer dan jepretan.
 *
 * AudioContext baru dibuat setelah gestur pengguna. Bila peramban memblokir
 * audio, kegagalan diabaikan agar alur foto tetap berjalan.
 */
export type FeedbackKind = 'tick' | 'shutter';

let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const Constructor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) {
    return null;
  }
  context ??= new Constructor();
  return context;
}

export function playFeedback(kind: FeedbackKind, enabled: boolean): void {
  if (!enabled) {
    return;
  }

  try {
    const audio = getContext();
    if (!audio) {
      return;
    }
    if (audio.state === 'suspended') {
      void audio.resume();
    }

    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    const duration = kind === 'tick' ? 0.05 : 0.12;

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(kind === 'tick' ? 880 : 440, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  } catch {
    // Suara adalah pelengkap; jangan hentikan alur capture.
  }
}
