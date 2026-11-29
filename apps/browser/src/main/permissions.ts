import { BrowserWindow, dialog, type Session, type WebContents } from 'electron';
import { getPermission, setPermission } from './profile';

/** Permissions a site gets only after the user says yes. */
const ASK: Record<string, string> = {
  media: 'use your camera and microphone',
  geolocation: 'know your location',
  notifications: 'show notifications',
  midiSysex: 'use your MIDI devices',
  'clipboard-read': 'see text and images copied to the clipboard',
  'display-capture': 'see your screen',
  idleDetection: 'know when you are actively using this device',
  openExternal: 'open an app on your computer',
  'window-management': 'manage windows on all your displays',
};

/** Always granted, as in Chrome. */
const ALLOW = new Set([
  'fullscreen',
  'clipboard-sanitized-write',
  'pointerLock',
  'keyboardLock',
  'speaker-selection',
]);

function originOf(url: string): string {
  try {
    const u = new URL(url);
    return u.origin === 'null' ? u.protocol : u.origin;
  } catch {
    return url;
  }
}

function mediaLabel(details: { mediaTypes?: string[] }): string {
  const types = details.mediaTypes ?? [];
  if (types.includes('video') && types.includes('audio')) return 'use your camera and microphone';
  if (types.includes('video')) return 'use your camera';
  if (types.includes('audio')) return 'use your microphone';
  return ASK.media!;
}

const pending = new Map<string, Promise<boolean>>();

async function ask(
  wc: WebContents,
  origin: string,
  permission: string,
  label: string,
  remember: boolean,
): Promise<boolean> {
  const key = `${origin}|${permission}`;
  const inflight = pending.get(key);
  if (inflight) return inflight;

  const run = (async () => {
    const parent = BrowserWindow.fromWebContents(wc) ?? BrowserWindow.getFocusedWindow();
    const host = origin.replace(/^https?:\/\//, '');
    const options = {
      type: 'question' as const,
      buttons: ['Allow', 'Block'],
      defaultId: 0,
      cancelId: 1,
      title: 'Permission request',
      message: `${host} wants to ${label}`,
      checkboxLabel: remember ? 'Remember my choice for this site' : undefined,
      checkboxChecked: remember,
    };
    const { response, checkboxChecked } = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options);
    const allowed = response === 0;
    if (remember && checkboxChecked) setPermission(origin, permission, allowed ? 'allow' : 'deny');
    return allowed;
  })();
  pending.set(key, run);
  try {
    return await run;
  } finally {
    pending.delete(key);
  }
}

export function setupPermissions(ses: Session, isPrivate: boolean): void {
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = details.requestingUrl || wc.getURL();
    const origin = originOf(url);

    if (ALLOW.has(permission)) return callback(true);
    if (url.startsWith('muvance:') || url.startsWith('chrome-extension:')) return callback(true);

    // Screen share requests go through setDisplayMediaRequestHandler; media covers camera and mic.
    const label =
      permission === 'media' ? mediaLabel(details as { mediaTypes?: string[] }) : ASK[permission];
    if (!label) return callback(false);
    if (permission === 'openExternal') {
      const external = (details as { externalURL?: string }).externalURL ?? '';
      const scheme = external.split(':')[0];
      void ask(
        wc,
        origin,
        `openExternal:${scheme}`,
        `open a "${scheme}:" link in another app`,
        !isPrivate,
      ).then(callback);
      return;
    }

    const saved = getPermission(origin, permission);
    if (saved) return callback(saved === 'allow');
    void ask(wc, origin, permission, label, !isPrivate).then(callback);
  });

  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    const origin = originOf(requestingOrigin);
    if (ALLOW.has(permission)) return true;
    if (origin.startsWith('chrome-extension:') || origin.startsWith('muvance:')) return true;
    if (permission in ASK) return getPermission(origin, permission) === 'allow';
    return true;
  });

  // USB, serial and HID stay off: sites must not reach hardware without a device chooser.
  ses.setDevicePermissionHandler(() => false);
}
