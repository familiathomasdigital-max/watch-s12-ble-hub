/**
 * Web Audio API synthesizer for "Encontrar Celular" (Find My Phone) alert
 * and subtle UI feedback without external audio assets.
 */

let activeAudioCtx: AudioContext | null = null;
let alertIntervalId: number | null = null;
let alertStopTimeoutId: number | null = null;

function getAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!activeAudioCtx || activeAudioCtx.state === 'closed') {
    activeAudioCtx = new AudioCtx();
  }
  if (activeAudioCtx.state === 'suspended') {
    void activeAudioCtx.resume();
  }
  return activeAudioCtx;
}

function playToneBurst(ctx: AudioContext, freq: number, durationSec: number, startOffset = 0): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

  gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + startOffset + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + durationSec + 0.02);
}

export function playConfirmBeep(): void {
  try {
    const ctx = getAudioContext();
    playToneBurst(ctx, 880, 0.09, 0);
    playToneBurst(ctx, 1174.66, 0.12, 0.1);
  } catch {
    // Ignore if audio context is blocked before user gesture
  }
}

export function stopFindPhoneAlert(): void {
  if (alertIntervalId !== null) {
    window.clearInterval(alertIntervalId);
    alertIntervalId = null;
  }
  if (alertStopTimeoutId !== null) {
    window.clearTimeout(alertStopTimeoutId);
    alertStopTimeoutId = null;
  }
}

export function playFindPhoneAlert(onStop?: () => void, durationMs = 6000): void {
  stopFindPhoneAlert();

  try {
    const ctx = getAudioContext();
    const ringOnce = () => {
      playToneBurst(ctx, 1046.5, 0.14, 0);
      playToneBurst(ctx, 1318.5, 0.14, 0.16);
      playToneBurst(ctx, 1567.98, 0.22, 0.32);
    };

    ringOnce();
    alertIntervalId = window.setInterval(ringOnce, 900);
    alertStopTimeoutId = window.setTimeout(() => {
      stopFindPhoneAlert();
      onStop?.();
    }, durationMs);
  } catch {
    onStop?.();
  }
}
