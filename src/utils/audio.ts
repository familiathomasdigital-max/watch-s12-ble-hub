/**
 * Web Audio API synthesizer for "Encontrar Celular" (Find My Phone) alert
 * and subtle UI feedback without external audio assets.
 */

let activeAudioCtx: AudioContext | null = null;
let alertIntervalId: number | null = null;
let alertStopTimeoutId: number | null = null;

function getOrCreateAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!activeAudioCtx || activeAudioCtx.state === 'closed') {
    activeAudioCtx = new AudioCtx();
  }
  return activeAudioCtx;
}

/**
 * Unlocks Web Audio on iOS/Bluefy during the first user gesture so later BLE
 * notifications can play the Find My Phone alert reliably.
 */
export function unlockAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    source.onended = () => source.disconnect();
  } catch {
    // Ignore if browser blocks audio before gesture
  }
}

async function getReadyAudioContext(): Promise<AudioContext> {
  const ctx = getOrCreateAudioContext();
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }
  return ctx;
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

  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };

  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + durationSec + 0.02);
}

export function playConfirmBeep(): void {
  void getReadyAudioContext()
    .then((ctx) => {
      playToneBurst(ctx, 880, 0.09, 0);
      playToneBurst(ctx, 1174.66, 0.12, 0.1);
    })
    .catch(() => {
      // Ignore if audio context is blocked before user gesture
    });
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

  void getReadyAudioContext()
    .then((ctx) => {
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
    })
    .catch(() => {
      onStop?.();
    });
}
