import { getSettings, type Ringtone } from './settings';

/**
 * Alert sounds, made on the fly (no sound files to download, so they work offline): a short chime,
 * and ringtones that repeat like a phone call until stopped.
 */

let ctx: AudioContext | null = null;

function audio() {
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Browsers only allow sound after a tap: call this on the first one. */
export function unlockAudio() {
  audio();
}

type Note = { at: number; freq: number; len: number; type?: OscillatorType; gain?: number };

function play(notes: Note[], out: AudioNode, c: AudioContext, start: number) {
  for (const n of notes) {
    const t = start + n.at;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = n.type ?? 'sine';
    osc.frequency.value = n.freq;
    const peak = n.gain ?? 0.3;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + n.len + 0.05);
  }
}

/** One round of each ringtone, and how long it lasts (it repeats after that). */
const patterns: Record<Ringtone, { notes: Note[]; every: number }> = {
  // Two quick double-buzzes, like a desk phone.
  classic: {
    every: 3,
    notes: [
      0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95,
    ].flatMap((at) => [
      { at, freq: 440, len: 0.05, type: 'square' as const, gain: 0.07 },
      { at, freq: 480, len: 0.05, type: 'square' as const, gain: 0.07 },
    ]),
  },
  marimba: {
    every: 1.8,
    notes: [
      { at: 0, freq: 659, len: 0.4 },
      { at: 0.15, freq: 784, len: 0.4 },
      { at: 0.3, freq: 988, len: 0.4 },
      { at: 0.45, freq: 784, len: 0.4 },
      { at: 0.75, freq: 659, len: 0.4 },
      { at: 0.9, freq: 988, len: 0.6 },
    ],
  },
  digital: {
    every: 1.2,
    notes: [0, 0.14, 0.28, 0.42].map((at) => ({
      at,
      freq: 2000,
      len: 0.09,
      type: 'square' as const,
      gain: 0.08,
    })),
  },
  bells: {
    every: 2.4,
    notes: [
      { at: 0, freq: 1047, len: 1.2, gain: 0.25 },
      { at: 0, freq: 2093, len: 0.6, gain: 0.08 },
      { at: 0.4, freq: 1319, len: 1.2, gain: 0.25 },
      { at: 0.8, freq: 1568, len: 1.4, gain: 0.25 },
      { at: 0.8, freq: 3136, len: 0.6, gain: 0.06 },
    ],
  },
};

function output(c: AudioContext) {
  const master = c.createGain();
  master.gain.value = getSettings().volume;
  master.connect(c.destination);
  return master;
}

/** The short alert for tasks that don't ring. */
export function chime() {
  if (!getSettings().chime) return;
  const c = audio();
  if (!c) return;
  play(
    [
      { at: 0, freq: 784, len: 0.9, gain: 0.22 },
      { at: 0.16, freq: 988, len: 0.9, gain: 0.22 },
      { at: 0.32, freq: 1319, len: 0.9, gain: 0.22 },
    ],
    output(c),
    c,
    c.currentTime + 0.02,
  );
}

let ringing: {
  timer: ReturnType<typeof setInterval>;
  stopAt: ReturnType<typeof setTimeout> | null;
  out: GainNode;
} | null = null;

/** Rings until `stopRinging()` (or the length chosen in settings). */
export function startRinging(
  tone: Ringtone = getSettings().ringtone,
  seconds: number = getSettings().ringSeconds,
  onEnd?: () => void,
) {
  stopRinging();
  const c = audio();
  if (!c) return;
  const out = output(c);
  const { notes, every } = patterns[tone];
  const round = () => {
    play(notes, out, c, c.currentTime + 0.03);
    navigator.vibrate?.([400, 200, 400]);
  };
  round();
  const timer = setInterval(round, every * 1000);
  const stopAt = seconds
    ? setTimeout(() => {
        stopRinging();
        onEnd?.();
      }, seconds * 1000)
    : null;
  ringing = { timer, stopAt, out };
}

export function stopRinging() {
  if (!ringing) return;
  clearInterval(ringing.timer);
  if (ringing.stopAt) clearTimeout(ringing.stopAt);
  // Cut off whatever is still sounding.
  const c = audio();
  if (c) ringing.out.gain.setTargetAtTime(0, c.currentTime, 0.02);
  navigator.vibrate?.(0);
  ringing = null;
}

export const isRinging = () => ringing !== null;

/** A few seconds of a ringtone, for choosing one in settings. */
export function previewRingtone(tone: Ringtone) {
  startRinging(tone, 4);
}
