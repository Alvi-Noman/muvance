import { Capacitor } from '@capacitor/core';
import { inAppBrowser, isAndroid, isIos } from './browser';

/** Why a camera or microphone couldn't start. */
export const mediaProblems = [
  'in-app',
  'dismissed',
  'system',
  'blocked',
  'missing',
  'busy',
  'other',
] as const;
export type MediaProblem = (typeof mediaProblems)[number];

export function mediaProblem(error: unknown): MediaProblem {
  const e = error instanceof Error ? error : new Error(String(error));
  const noApi = typeof navigator !== 'undefined' && !navigator.mediaDevices?.getUserMedia;
  if (noApi) return 'in-app';
  if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
    if (inAppBrowser()) return 'in-app';
    // Chrome says "Permission dismissed" when the question was closed without an answer, and
    // "Permission denied by system" when Windows, macOS or Android blocks the browser itself.
    if (/dismiss/i.test(e.message)) return 'dismissed';
    if (/system/i.test(e.message)) return 'system';
    return 'blocked';
  }
  if (isMissingDevice(e)) return 'missing';
  if (e.name === 'NotReadableError' || e.name === 'AbortError') return 'busy';
  return 'other';
}

/** Says why the camera or microphone couldn't start, in words people can act on. */
export function mediaErrorMessage(error: unknown, what: 'camera' | 'microphone') {
  const e = error instanceof Error ? error : new Error(String(error));
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const What = what === 'camera' ? 'Camera' : 'Microphone';

  switch (mediaProblem(error)) {
    case 'in-app':
      return `This page can't use your ${what} here. Open the meeting link in ${isIos() ? 'Safari' : 'Chrome'} instead.`;
    case 'dismissed':
      return `Your ${what} needs your permission. Try again, and choose Allow when you're asked.`;
    case 'system':
      if (isAndroid()) {
        return `Your phone is blocking your browser from using the ${what}. Open Settings → Apps → your browser → Permissions → ${What} → Allow, then come back here.`;
      }
      if (/windows/i.test(agent)) {
        return `Windows is blocking your ${what}. Open Settings → Privacy & security → ${What}, turn on access, including "Let desktop apps access your ${what}", then reload this page.`;
      }
      if (/mac/i.test(agent)) {
        return `macOS is blocking your ${what}. Open System Settings → Privacy & Security → ${What}, allow your browser, then reload this page.`;
      }
      return `Your computer is blocking the browser from using your ${what}. Allow it in your system's privacy settings, then reload.`;
    case 'blocked':
      if (Capacitor.isNativePlatform()) {
        return `Your phone is blocking the ${what}. Open Settings → Apps → Muvance Meet → Permissions → ${What} → Allow, then come back here.`;
      }
      if (isIos()) {
        return /crios|fxios|edgios/i.test(agent)
          ? `Your ${what} is blocked. Open the iPhone's Settings → Apps → your browser, turn on ${What}, then reload this page.`
          : `Your ${what} is blocked. Tap the button beside the address, then Website Settings → ${What} → Allow, and reload this page.`;
      }
      if (isAndroid()) {
        return `Your ${what} is blocked for this site. Tap the icon left of the address → Permissions → ${What} → Allow, then come back here.`;
      }
      return `Your browser is blocking the ${what} for this site. Click the icon left of the address (a lock or sliders), set ${What} to Allow, then reload the page.`;
    case 'missing':
      return `No ${what} found. Plug one in (or a headset), then try again.`;
    case 'busy':
      return `Your ${what} is being used by something else (a phone call, WhatsApp, Zoom, another tab…). Close it and try again.`;
    default:
      return `Couldn't start your ${what} (${e.name || 'error'}: ${e.message}).`;
  }
}

/** The same, told to the host about a guest. */
export const guestMicHelp: Record<MediaProblem, string> = {
  'in-app': 'They need to open the link in Chrome or Safari.',
  dismissed: 'They closed the permission question. Ask them to tap "Turn on mic" and choose Allow.',
  system: "Their device's settings block the microphone for their browser.",
  blocked: 'They blocked the microphone for this site. Their screen shows how to allow it.',
  missing: 'Their device has no microphone connected.',
  busy: 'Another app is using their microphone. Ask them to close it and tap "Turn on mic".',
  other: 'Ask them to reload the page and join again.',
};

/** Reads the "mic" attribute a guest's page sets when their microphone can't start. */
export function parseMicAttribute(value: string | undefined) {
  if (!value) return null;
  const [reason, device = ''] = value.split('|');
  const known = mediaProblems.find((p) => p === reason);
  return known ? { reason: known, device: device.slice(0, 60) } : null;
}

/** A saved device that's gone (unplugged, or ids changed) fails; then the default one is used. */
export function isMissingDevice(error: unknown) {
  const name = (error as Error | undefined)?.name;
  return name === 'OverconstrainedError' || name === 'NotFoundError';
}
