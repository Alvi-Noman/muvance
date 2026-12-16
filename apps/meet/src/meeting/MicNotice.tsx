import { Check, Copy, ExternalLink, MicOff, X } from 'lucide-react';
import { useRoomContext } from '@livekit/components-react';
import { inAppBrowser, isIos, realBrowserLink } from '@/lib/browser';
import { mediaErrorMessage, mediaProblem } from '@/lib/media-errors';
import { useCopy } from '@/lib/use-copy';
import { useCall } from './call-context';
import { type MicState, useMicRecovery } from './use-mic';

/** Across the top of the call while your microphone isn't working: what's wrong, and a way out. */
export function MicNotice({ mic }: { mic: MicState }) {
  const room = useRoomContext();
  const { prefs } = useCall();
  const retry = () => void mic.turnOn(room.localParticipant, prefs.audioDeviceId);
  useMicRecovery(!!mic.error, retry);

  if (mic.waiting) {
    return (
      <div role="status" className="bg-sky-600 px-4 py-2.5 text-center text-sm font-medium">
        Waiting for your microphone. If you're asked for permission, choose Allow.
      </div>
    );
  }
  if (!mic.error) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-red-600 px-4 py-2.5 text-sm"
    >
      <MicOff className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 basis-56">
        <strong className="font-semibold">Nobody can hear you.</strong>{' '}
        {mediaErrorMessage(mic.error, 'microphone')}
      </p>
      {mediaProblem(mic.error) === 'in-app' ? (
        <RealBrowserButtons />
      ) : (
        <button
          type="button"
          onClick={retry}
          className="rounded-full bg-white px-4 py-2 font-medium text-neutral-950"
        >
          Turn on mic
        </button>
      )}
      <button
        type="button"
        onClick={mic.dismiss}
        aria-label="Close"
        className="rounded-full p-1.5 hover:bg-white/15"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/** Gets someone out of Messenger's or Instagram's own browser. */
export function RealBrowserButtons() {
  const { copied, copy } = useCopy();
  const link = realBrowserLink();
  return (
    <span className="flex flex-wrap gap-2">
      {link && (
        <a
          href={link}
          className="inline-flex items-center gap-2 rounded-full bg-neutral-950 px-4 py-2 text-sm font-medium text-white"
        >
          <ExternalLink className="size-4" /> Open in {isIos() ? 'Safari' : 'Chrome'}
        </a>
      )}
      <button
        type="button"
        onClick={() => void copy(window.location.href)}
        className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-neutral-950 ring-1 ring-black/10"
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </span>
  );
}

/** In the lobby, before they join from inside another app. */
export function InAppWarning() {
  const app = inAppBrowser();
  if (!app) return null;
  return (
    <div role="alert" className="mx-auto mb-4 w-full max-w-6xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-100 p-4 text-sm text-amber-950">
        <p className="min-w-0 flex-1 basis-56">
          <strong className="font-semibold">You opened this inside {app}.</strong> Your microphone
          may not work here. Open the meeting in {isIos() ? 'Safari' : 'Chrome'} so people can hear
          you.
        </p>
        <RealBrowserButtons />
      </div>
    </div>
  );
}
