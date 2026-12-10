import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * What the video and audio players share: the element's state for drawing the controls, saving
 * the position while playing, and noticing when a lesson has been watched.
 */

export interface PlayerHandle {
  time: () => number;
  seek: (seconds: number) => void;
}

interface Options {
  ref: RefObject<HTMLMediaElement | null>;
  start: number;
  /** The length read when it was uploaded: some screen recordings don't carry their own. */
  length: number | null;
  onSave: (position: number) => void;
  /** Once, when nearly all of it has played. */
  onWatched: () => void;
  /** It played to the very end. */
  onEnd: () => void;
}

const SAVE_EVERY_MS = 10_000;
const WATCHED = 0.92;
export const speeds = [0.75, 1, 1.25, 1.5, 1.75, 2];

const setting = (key: string, fallback: number) => {
  const value = Number(localStorage.getItem(key) ?? NaN);
  return Number.isFinite(value) ? value : fallback;
};

export function useMedia({ ref, start, length, onSave, onWatched, onEnd }: Options) {
  const [state, setState] = useState({
    playing: false,
    waiting: false,
    ended: false,
    failed: false,
    time: start,
    duration: length ?? 0,
    buffered: 0,
    volume: setting('academy-volume', 1),
    muted: false,
    rate: setting('academy-speed', 1),
  });
  const patch = useCallback(
    (next: Partial<typeof state>) => setState((s) => ({ ...s, ...next })),
    [],
  );
  const callbacks = useRef({ onSave, onWatched, onEnd });
  const at = useRef({ time: start, saved: start, savedAt: 0, watched: false });

  useEffect(() => {
    callbacks.current = { onSave, onWatched, onEnd };
  });

  const save = useCallback(() => {
    const now = at.current;
    if (Math.abs(now.time - now.saved) < 1) return;
    now.saved = now.time;
    now.savedAt = Date.now();
    callbacks.current.onSave(now.time);
  }, []);

  // Leaving the lesson, switching tabs and closing the page all keep your place.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [save]);

  type E = React.SyntheticEvent<HTMLMediaElement>;
  const lengthOf = (el: HTMLMediaElement) =>
    Number.isFinite(el.duration) ? el.duration : (length ?? 0);
  const events = {
    onLoadedMetadata: (e: E) => {
      const el = e.currentTarget;
      el.volume = state.volume;
      el.playbackRate = state.rate;
      if (start > 1 && start < lengthOf(el) - 2) el.currentTime = start;
      patch({ duration: lengthOf(el), failed: false });
    },
    onDurationChange: (e: E) => patch({ duration: lengthOf(e.currentTarget) }),
    onTimeUpdate: (e: E) => {
      const { currentTime: time, paused, seeking } = e.currentTarget;
      const duration = lengthOf(e.currentTarget);
      const now = at.current;
      now.time = time;
      patch({ time });
      if (paused || seeking) return;
      if (Date.now() - now.savedAt > SAVE_EVERY_MS) save();
      if (!now.watched && duration && time / duration >= WATCHED) {
        now.watched = true;
        callbacks.current.onWatched();
      }
    },
    onProgress: (e: E) => {
      const { buffered, currentTime } = e.currentTarget;
      let end = 0;
      for (let i = 0; i < buffered.length; i++)
        if (buffered.start(i) <= currentTime + 1) end = Math.max(end, buffered.end(i));
      patch({ buffered: end });
    },
    onPlay: () => patch({ playing: true, ended: false }),
    onPause: () => {
      patch({ playing: false });
      save();
    },
    onWaiting: () => patch({ waiting: true }),
    onPlaying: () => patch({ waiting: false }),
    onCanPlay: () => patch({ waiting: false }),
    onSeeked: () => patch({ ended: false }),
    onEnded: () => {
      patch({ ended: true, playing: false });
      if (!at.current.watched) {
        at.current.watched = true;
        callbacks.current.onWatched();
      }
      callbacks.current.onEnd();
    },
    onVolumeChange: (e: E) => {
      const { volume, muted } = e.currentTarget;
      patch({ volume, muted });
      localStorage.setItem('academy-volume', String(volume));
    },
    onRateChange: (e: E) => patch({ rate: e.currentTarget.playbackRate }),
    onError: () => patch({ failed: true, waiting: false, playing: false }),
  };

  const toggle = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
  }, [ref]);

  const seek = useCallback(
    (seconds: number) => {
      const el = ref.current;
      if (!el) return;
      const end = Number.isFinite(el.duration) ? el.duration : seconds;
      el.currentTime = Math.min(Math.max(0, seconds), end);
      patch({ time: el.currentTime });
    },
    [ref, patch],
  );

  const skip = useCallback(
    (seconds: number) => ref.current && seek(ref.current.currentTime + seconds),
    [ref, seek],
  );

  const setRate = useCallback(
    (rate: number) => {
      if (!ref.current) return;
      ref.current.playbackRate = rate;
      localStorage.setItem('academy-speed', String(rate));
    },
    [ref],
  );

  const setVolume = useCallback(
    (volume: number) => {
      const el = ref.current;
      if (!el) return;
      el.volume = Math.min(1, Math.max(0, volume));
      el.muted = el.volume === 0;
    },
    [ref],
  );

  const toggleMute = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (el.volume === 0) el.volume = 0.6;
    el.muted = !el.muted && el.volume > 0;
  }, [ref]);

  return { state, events, toggle, seek, skip, setRate, setVolume, toggleMute };
}

/** Shows the lesson on the lock screen and lets headphone buttons work. */
export function useMediaSession(title: string, course: string, skip: (seconds: number) => void) {
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({ title, artist: course, album: 'Muvance Academy' });
    session.setActionHandler('seekbackward', () => skip(-10));
    session.setActionHandler('seekforward', () => skip(10));
    return () => {
      session.metadata = null;
      session.setActionHandler('seekbackward', null);
      session.setActionHandler('seekforward', null);
    };
  }, [title, course, skip]);
}

/** Typing somewhere, or a panel is open: the player's keys stay out of the way. */
export function isTyping(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  return (
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    Boolean(el?.closest('input, textarea, select, [contenteditable], [role="dialog"]'))
  );
}
