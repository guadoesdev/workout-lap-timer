import type { NotificationSettings } from '../types/workout';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Call inside user gesture handlers (START, LAP, Test Alert) so iOS/Android
 * unlock audio playback before background countdowns finish.
 */
export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore audio errors on restricted environments
  }
}

function playTone(
  ctx: AudioContext,
  startOffsetSec: number,
  frequencyHz: number,
  durationSec: number,
  gainPeak = 0.24
): void {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(frequencyHz, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export function playRestCompleteSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    playTone(ctx, 0, 783.99, 0.16, 0.22);
    playTone(ctx, 0.18, 987.77, 0.16, 0.24);
    playTone(ctx, 0.36, 1174.66, 0.34, 0.28);
  } catch {
    // Ignore audio errors
  }
}

export function playWarmupCompleteSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    playTone(ctx, 0, 523.25, 0.18, 0.2);
    playTone(ctx, 0.2, 659.25, 0.28, 0.24);
  } catch {
    // Ignore audio errors
  }
}

export function playCooldownCompleteSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    playTone(ctx, 0, 659.25, 0.22, 0.18);
    playTone(ctx, 0.22, 523.25, 0.34, 0.22);
  } catch {
    // Ignore audio errors
  }
}

export function playLapFeedbackSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    playTone(ctx, 0, 660, 0.08, 0.12);
  } catch {
    // Ignore audio errors
  }
}

export function playExtendWindowCue(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    playTone(ctx, 0, 587.33, 0.09, 0.14);
    playTone(ctx, 0.11, 587.33, 0.09, 0.14);
  } catch {
    // Ignore audio errors
  }
}

export function triggerVibration(pattern: number[] = [180, 90, 180, 90, 260]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on unsupported browsers
  }
}

export function firePhaseCompletionAlerts(
  kind: 'rest' | 'warmup' | 'cooldown',
  settings: NotificationSettings,
  onFlash: () => void
): void {
  if (settings.sound) {
    if (kind === 'rest') {
      playRestCompleteSound();
    } else if (kind === 'warmup') {
      playWarmupCompleteSound();
    } else {
      playCooldownCompleteSound();
    }
  }
  if (settings.vibration) {
    triggerVibration();
  }
  if (settings.screenFlash) {
    onFlash();
  }
}
