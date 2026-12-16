import { Track } from 'livekit-client';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { inAppBrowser } from '@/lib/browser';
import { mediaProblem, parseMicAttribute } from '@/lib/media-errors';
import { startMic } from './use-mic';

const fail = (name: string, message = '') => Object.assign(new Error(message), { name });

beforeAll(() => {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: () => Promise.reject(new Error('unused')) },
    configurable: true,
  });
});

/** A participant whose microphone gives each result in turn: an error, or null for "it's on". */
function fakeLocal(results: (Error | null)[], staleTrack = false) {
  let published = staleTrack;
  const local = {
    isMicrophoneEnabled: false,
    setMicrophoneEnabled: vi.fn(async () => {
      const result = results.shift();
      if (result) throw result;
      local.isMicrophoneEnabled = true;
      return undefined;
    }),
    getTrackPublication: vi.fn((source: Track.Source) =>
      published && source === Track.Source.Microphone
        ? { track: { mediaStreamTrack: {} } }
        : undefined,
    ),
    unpublishTrack: vi.fn(async () => {
      published = false;
      return undefined;
    }),
  };
  return local;
}
const run = (local: ReturnType<typeof fakeLocal>, id = '') =>
  startMic(local as unknown as Parameters<typeof startMic>[0], id, 0);

describe('startMic', () => {
  it('falls back to the default microphone and drops the track tied to the old one', async () => {
    const local = fakeLocal([fail('OverconstrainedError'), null], true);
    await run(local, 'gone');
    expect(local.unpublishTrack).toHaveBeenCalledOnce();
    expect(local.setMicrophoneEnabled.mock.calls).toEqual([
      [true, { deviceId: 'gone' }],
      [true, {}],
    ]);
  });

  it('tries again when the microphone is still busy', async () => {
    const local = fakeLocal([fail('NotReadableError'), null]);
    await run(local);
    expect(local.setMicrophoneEnabled).toHaveBeenCalledTimes(2);
  });

  it('asks only once when permission is refused', async () => {
    const local = fakeLocal([fail('NotAllowedError', 'Permission denied')]);
    await expect(run(local, 'saved')).rejects.toThrow('Permission denied');
    expect(local.setMicrophoneEnabled).toHaveBeenCalledOnce();
  });
});

describe('why a microphone failed', () => {
  it('tells a closed question from a block', () => {
    expect(mediaProblem(fail('NotAllowedError', 'Permission dismissed'))).toBe('dismissed');
    expect(mediaProblem(fail('NotAllowedError', 'Permission denied by system'))).toBe('system');
    expect(mediaProblem(fail('NotAllowedError', 'Permission denied'))).toBe('blocked');
    expect(mediaProblem(fail('NotReadableError'))).toBe('busy');
  });

  it('spots browsers inside other apps, not real ones', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
    expect(inAppBrowser(`${iphone} Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]`)).toBe('Facebook');
    expect(inAppBrowser(`${iphone} Mobile/15E148 Instagram 350.0`)).toBe('Instagram');
    expect(inAppBrowser(`${iphone} Version/18.0 Mobile/15E148 Safari/604.1`)).toBeNull();
    expect(
      inAppBrowser('Mozilla/5.0 (Linux; Android 14; K) Chrome/140.0.0.0 Mobile Safari/537.36'),
    ).toBeNull();
  });

  it('ignores attributes it does not know', () => {
    expect(parseMicAttribute('busy|Mac, Safari')).toEqual({
      reason: 'busy',
      device: 'Mac, Safari',
    });
    expect(parseMicAttribute('nonsense|x')).toBeNull();
    expect(parseMicAttribute('')).toBeNull();
  });
});
