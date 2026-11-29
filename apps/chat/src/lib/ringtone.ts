/**
 * Call sounds, played with Web Audio so there are no sound files to load.
 *
 * The ringtone is a soft bell melody: each note is a sine tone with a few bell-like overtones that
 * fade at different speeds, through a short echo, so it sounds warm rather than beepy. It rises
 * and answers itself (two phrases), then rests, and repeats until the call is answered.
 *
 * Browsers only play sound once the page has been clicked or tapped; `unlockAudio` is called on the
 * first touch so a call that comes in later can ring.
 */

let ctx: AudioContext | undefined;
let out: AudioNode | undefined;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    // A gentle echo, mixed under the dry sound.
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.23;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 3200;
    master.connect(ctx.destination);
    master.connect(delay);
    delay.connect(soften).connect(feedback).connect(delay);
    soften.connect(wet).connect(ctx.destination);
    out = master;
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return { ctx, out: out! };
}

const ANDROID_APP_KEY = 'mvc-android-app';

/**
 * This phone has the Muvance Chat Android app, which rings for calls itself (with the same
 * ringtone, on the ringtone volume). The chat page then stays quiet, so only one ringtone plays.
 * The app opens the page with an "android-app://" referrer; it's remembered for the device (the
 * app and Chrome share the site's storage), and the service worker is told (see sw.js).
 */
export function isAndroidApp() {
  try {
    if (document.referrer.startsWith('android-app://com.muvance.chat')) {
      if (localStorage.getItem(ANDROID_APP_KEY) !== '1') {
        localStorage.setItem(ANDROID_APP_KEY, '1');
        void caches
          ?.open('muvance-device')
          .then((c) => c.put('/android-app', new Response('1')))
          .catch(() => {});
      }
      return true;
    }
    return localStorage.getItem(ANDROID_APP_KEY) === '1';
  } catch {
    return false;
  }
}

export function unlockAudio() {
  try {
    audio();
  } catch {
    // No audio on this device.
  }
}

/** One bell note at time `t`. */
function bell(at: number, freq: number, { volume = 0.16, length = 1.6 } = {}) {
  const { ctx: a, out: dest } = audio();
  // Overtones of a soft bell / marimba: ratio, loudness, how quickly it fades.
  const partials: [number, number, number][] = [
    [1, 1, 1],
    [2, 0.32, 0.55],
    [3.01, 0.12, 0.35],
    [4.2, 0.06, 0.2],
  ];
  for (const [ratio, level, decay] of partials) {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    const peak = volume * level;
    const end = at + length * decay;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(dest);
    osc.start(at);
    osc.stop(end + 0.05);
  }
}

// Notes (Hz).
const E5 = 659.25;
const Gs5 = 830.61;
const B5 = 987.77;
const Cs6 = 1108.73;
const E6 = 1318.51;
const Fs5 = 739.99;

/** The ringtone's melody: [seconds from the start, note]. Lasts about 2.4 s, then a rest. */
const MELODY: [number, number][] = [
  [0, E5],
  [0.16, Gs5],
  [0.32, B5],
  [0.48, E6],
  [0.8, Cs6],
  [0.96, B5],
  [1.12, Gs5],
  [1.28, Fs5],
  [1.44, B5],
];
const RING_EVERY = 3.4;

/** The caller hears a softer two-note tone while the other side rings. */
const RINGBACK: [number, number][] = [
  [0, B5],
  [0.22, E6],
];
const RINGBACK_EVERY = 2.6;

function loop(pattern: [number, number][], every: number, volume: number, vibrate: boolean) {
  let stopped = false;
  let timer: number | undefined;
  const play = () => {
    if (stopped) return;
    try {
      const { ctx: a } = audio();
      const start = a.currentTime + 0.05;
      for (const [offset, freq] of pattern) bell(start + offset, freq, { volume });
    } catch {
      // No audio: the screen (and vibration) still shows the call.
    }
    if (vibrate) navigator.vibrate?.([500, 250, 500]);
    timer = window.setTimeout(play, every * 1000);
  };
  play();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    if (vibrate) navigator.vibrate?.(0);
  };
}

export const callSounds = {
  /** An incoming call. Returns a function that stops it. */
  ring: () => loop(MELODY, RING_EVERY, 0.24, true),
  /** Waiting for the other side to answer. */
  ringback: () => loop(RINGBACK, RINGBACK_EVERY, 0.07, false),
  /** Someone joined. */
  joined: () => {
    try {
      const { ctx: a } = audio();
      const t = a.currentTime + 0.03;
      bell(t, B5, { volume: 0.08, length: 0.9 });
      bell(t + 0.12, E6, { volume: 0.08, length: 0.9 });
    } catch {
      // Silent.
    }
  },
  /** The call ended. */
  ended: () => {
    try {
      const { ctx: a } = audio();
      const t = a.currentTime + 0.03;
      bell(t, E6, { volume: 0.08, length: 0.9 });
      bell(t + 0.14, B5, { volume: 0.08, length: 0.9 });
      bell(t + 0.28, E5, { volume: 0.08, length: 1.2 });
    } catch {
      // Silent.
    }
  },
};
