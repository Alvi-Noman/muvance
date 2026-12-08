import type { MeDto } from '@muvance/shared';
import {
  getState,
  loadLocal,
  onLocalChange,
  setMe,
  setStatus,
  SignedOutError,
  syncOnce,
} from './store';

const isLocal = () =>
  window.location.hostname === 'localhost' || /^[\d.]+$/.test(window.location.hostname);

/** The Muvance account sign-in page, coming back here afterwards. */
export function accountsUrl(path = '/') {
  const base = isLocal()
    ? 'http://localhost:5178'
    : `${window.location.protocol}//accounts.${window.location.hostname.split('.').slice(-2).join('.')}`;
  const url = new URL(path, base);
  url.searchParams.set('continue', window.location.origin + '/');
  return url.toString();
}

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;

/** Syncs now (or right after the one in progress). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    if (!navigator.onLine) {
      setStatus('offline');
      return;
    }
    setStatus('syncing');
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
      setStatus('idle');
    } catch (error) {
      if (error instanceof SignedOutError) setStatus('signed-out');
      else if (error instanceof TypeError) setStatus('offline');
      else setStatus('error');
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Soon after a change (a burst of typing is sent once). */
function syncSoon() {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 700);
}

/** Who's signed in. null: signed out. undefined: can't tell (no connection). */
async function fetchMe(): Promise<MeDto | null | undefined> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });
    if (res.status === 401) return null;
    if (!res.ok) return undefined;
    return (await res.json()) as MeDto;
  } catch {
    return undefined;
  }
}

/**
 * Starts the app: what's on the device first (instantly, offline too), then the account and a
 * sync. Resolves to 'signed-out' when the account must sign in (online, no session).
 */
export async function start(): Promise<'ready' | 'signed-out' | 'needs-connection'> {
  await loadLocal();
  onLocalChange(syncSoon);
  window.addEventListener('online', () => void syncNow());
  window.addEventListener('offline', () => setStatus('offline'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, 30_000);

  const me = await fetchMe();
  if (me === null) return 'signed-out';
  if (me) {
    if (me.mustChangePassword) return 'signed-out';
    await setMe({ id: me.id, name: me.name, avatarUrl: me.avatarUrl, role: me.role });
    void syncNow();
    return 'ready';
  }
  // No connection: carry on with what's here, if anything.
  setStatus('offline');
  return getState().me ? 'ready' : 'needs-connection';
}
