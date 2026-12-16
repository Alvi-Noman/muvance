import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { type LocalParticipant, Track } from 'livekit-client';
import { deviceLabel } from '@/lib/browser';
import { mediaProblem } from '@/lib/media-errors';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type MicOwner = Pick<
  LocalParticipant,
  'setMicrophoneEnabled' | 'getTrackPublication' | 'unpublishTrack' | 'isMicrophoneEnabled'
>;

/**
 * Turns the microphone on: the saved one, else the device's default, and once more after a pause,
 * because phones can take a moment to free a microphone that was just in use.
 */
export async function startMic(local: MicOwner, deviceId: string, pause = 800) {
  const attempts = [...(deviceId ? [{ deviceId }] : []), {}, {}];
  let failure: unknown;
  for (const [i, options] of attempts.entries()) {
    if (i > 0 && i === attempts.length - 1) await sleep(pause);
    try {
      await local.setMicrophoneEnabled(true, options);
      if (local.isMicrophoneEnabled) return;
      failure = new Error('The microphone did not turn on');
    } catch (error) {
      failure = error;
      // Asking again won't change a "no".
      if (['in-app', 'dismissed', 'system', 'blocked'].includes(mediaProblem(error))) break;
    }
    // A muted track stays tied to its old microphone, which may be gone: start from a new one.
    const stale = local.getTrackPublication(Track.Source.Microphone)?.track;
    if (stale) await local.unpublishTrack(stale.mediaStreamTrack).catch(() => undefined);
  }
  throw failure;
}

/** Runs `retry` when a microphone that failed may work again. */
export function useMicRecovery(failed: boolean, retry: () => void) {
  const again = useEffectEvent(retry);
  useEffect(() => {
    if (!failed) return;
    let stopped = false;
    let status: PermissionStatus | undefined;
    // They were let in while in another app, or are back from the phone's settings.
    const onVisible = () => {
      if (document.visibilityState === 'visible') again();
    };
    const onDevices = () => again();
    const onPermission = () => {
      if (status?.state === 'granted') again();
    };
    document.addEventListener('visibilitychange', onVisible);
    navigator.mediaDevices?.addEventListener?.('devicechange', onDevices);
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((s) => {
        if (stopped) return;
        status = s;
        s.addEventListener('change', onPermission);
      })
      .catch(() => {}); // Not every browser can tell.
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDevices);
      status?.removeEventListener('change', onPermission);
    };
  }, [failed]);
}

export interface MicState {
  /** Why the microphone couldn't start, until it does or the notice is closed. */
  error: unknown;
  /** The browser is probably showing its permission question. */
  waiting: boolean;
  turnOn: (local: LocalParticipant, deviceId: string) => Promise<boolean>;
  dismiss: () => void;
}

/** The microphone in a call, and what to tell people (and the hosts) when it doesn't start. */
export function useMic(): MicState {
  const [error, setError] = useState<unknown>(null);
  const [waiting, setWaiting] = useState(false);
  const running = useRef(false);

  const turnOn = useCallback(async (local: LocalParticipant, deviceId: string) => {
    if (running.current) {
      setWaiting(true);
      return false;
    }
    running.current = true;
    const timer = setTimeout(() => setWaiting(true), 2500);
    try {
      await startMic(local, deviceId);
      setError(null);
      if (local.attributes.mic) void local.setAttributes({ mic: '' }).catch(() => {});
      return true;
    } catch (failure) {
      console.error('Microphone failed', failure);
      setError(failure ?? new Error('Unknown error'));
      // Hosts see this, so they know why someone is silent.
      const mic = `${mediaProblem(failure)}|${deviceLabel()}`;
      if (local.attributes.mic !== mic) void local.setAttributes({ mic }).catch(() => {});
      return false;
    } finally {
      clearTimeout(timer);
      setWaiting(false);
      running.current = false;
    }
  }, []);

  const dismiss = useCallback(() => setError(null), []);
  return { error, waiting, turnOn, dismiss };
}
