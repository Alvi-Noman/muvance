import { BrowserWindow, app, net, safeStorage, session, shell } from 'electron';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import type { AccountInfo } from '../shared/types';
import { APP_ICON, SIGNIN_UI_URL, UI_PRELOAD } from './paths';
import { createStore, type JsonStore } from './store';

/**
 * Muvance Browser needs a Muvance account. The browser signs in against the accounts API,
 * keeps the token encrypted with Windows' data protection (safeStorage), checks it at start and
 * every 30 minutes, and locks itself when the account is signed out remotely or disabled.
 */

export const ACCOUNTS_URL = (
  process.env.MUVANCE_ACCOUNTS_URL || 'https://accounts.muvance.com'
).replace(/\/$/, '');
const API = `${ACCOUNTS_URL}/api/auth/browser`;
/** How long the browser keeps working without reaching the server (e.g. offline on a trip). */
const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60_000;
const RECHECK_MS = 30 * 60_000;

interface StoredAccount {
  /** safeStorage-encrypted token, base64. */
  token: string | null;
  me: AccountInfo | null;
  /** Last time the server confirmed the token. */
  verifiedAt: number;
  /** Account that last used this browser profile, to clear its data if someone else signs in. */
  lastUserId: string | null;
}

/** Emits 'changed' (AccountInfo | null) and 'locked' (reason string). */
export const accountEvents = new EventEmitter();

let store: JsonStore<StoredAccount>;
let signInWindow: BrowserWindow | null = null;
let recheckTimer: NodeJS.Timeout | null = null;
let locking = false;

export function initAccount(): void {
  store = createStore<StoredAccount>('account', {
    token: null,
    me: null,
    verifiedAt: 0,
    lastUserId: null,
  });
}

export function currentAccount(): AccountInfo | null {
  return store.get().token ? store.get().me : null;
}

/** True while windows are being closed for sign-out (the app must not quit then). */
export function isLocking(): boolean {
  return locking;
}

export function isSignInWindow(wc: Electron.WebContents): boolean {
  return !!signInWindow && !signInWindow.isDestroyed() && signInWindow.webContents === wc;
}

function readToken(): string | null {
  const enc = store.get().token;
  if (!enc) return null;
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'));
  } catch {
    return null;
  }
}

function saveToken(token: string | null): void {
  const enc =
    token && safeStorage.isEncryptionAvailable()
      ? safeStorage.encryptString(token).toString('base64')
      : null;
  store.update((s) => ({ ...s, token: enc }));
  store.flush();
}

function toInfo(me: Record<string, unknown>): AccountInfo {
  return {
    id: String(me.id ?? ''),
    name: String(me.name ?? ''),
    email: (me.address as string) || (me.email as string) || null,
    username: (me.username as string) ?? null,
    mustChangePassword: Boolean(me.mustChangePassword),
  };
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body.error?.message) return body.error.message;
  } catch {
    // Not JSON.
  }
  return `The Muvance account server answered ${res.status}. Try again in a moment.`;
}

type Check = 'ok' | 'signed-out' | 'offline';

/** Asks the server whether the saved sign-in is still valid. */
async function verify(): Promise<Check> {
  const token = readToken();
  if (!token) return 'signed-out';
  try {
    const res = await net.fetch(`${API}/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    } as RequestInit);
    if (res.status === 401 || res.status === 403) return 'signed-out';
    if (!res.ok) return 'offline';
    const me = toInfo((await res.json()) as Record<string, unknown>);
    store.update((s) => ({ ...s, me, verifiedAt: Date.now() }));
    accountEvents.emit('changed', me);
    void ensureWebSession();
    return 'ok';
  } catch {
    return 'offline';
  }
}

function clearSignIn(): void {
  saveToken(null);
  store.update((s) => ({ ...s, me: null, verifiedAt: 0 }));
  store.flush();
  accountEvents.emit('changed', null);
}

/** Signs in with a Muvance username/email and password. Returns an error message on failure. */
export async function signIn(
  identifier: string,
  password: string,
): Promise<{ ok: true; me: AccountInfo } | { ok: false; message: string }> {
  let res: Response;
  try {
    res = await net.fetch(`${API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier,
        password,
        device: `Muvance Browser on ${os.hostname()}`,
      }),
      cache: 'no-store',
    } as RequestInit);
  } catch {
    return { ok: false, message: "Can't reach the Muvance account server. Check your connection." };
  }
  if (!res.ok) return { ok: false, message: await errorMessage(res) };
  const body = (await res.json()) as { token: string; me: Record<string, unknown> };
  const me = toInfo(body.me);
  if (!safeStorage.isEncryptionAvailable()) {
    return { ok: false, message: 'Windows could not protect the sign-in on this PC.' };
  }
  const previous = store.get().lastUserId;
  saveToken(body.token);
  store.update((s) => ({ ...s, me, verifiedAt: Date.now(), lastUserId: me.id }));
  store.flush();
  if (previous && previous !== me.id) accountEvents.emit('switched-user', previous, me.id);
  accountEvents.emit('changed', me);
  void ensureWebSession();
  return { ok: true, me };
}

let beforeSignOut: (() => Promise<void>) | null = null;

/** Runs before every sign-out, while the token still works (e.g. to upload the last activity). */
export function setBeforeSignOut(fn: () => Promise<void>): void {
  beforeSignOut = fn;
}

/** Signs out on this PC (and ends the sign-in on the server). */
export async function signOut(): Promise<void> {
  await beforeSignOut?.().catch(() => {});
  const token = readToken();
  clearSignIn();
  await removeWebSession();
  if (token) {
    await net
      .fetch(`${API}/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      } as RequestInit)
      .catch(() => {});
  }
}

/**
 * Opens accounts.muvance.com in a small window of its own (to set a password or reset one).
 * Not the system browser: if Muvance is the default browser, that would come back here, locked.
 */
export function openAccountsSite(path = ''): void {
  const win = new BrowserWindow({
    width: 1000,
    height: 760,
    title: 'Muvance account',
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    autoHideMenuBar: true,
    parent: signInWindow && !signInWindow.isDestroyed() ? signInWindow : undefined,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  // Stay on the accounts site; anything else opens outside.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => {
    if (!e.url.startsWith(ACCOUNTS_URL)) e.preventDefault();
  });
  void win.loadURL(`${ACCOUNTS_URL}${path}`);
}

// ---- The sign-in window ----------------------------------------------------

function showSignInWindow(reason: string | null): Promise<void> {
  return new Promise((resolve) => {
    if (signInWindow && !signInWindow.isDestroyed()) {
      signInWindow.focus();
      signInWindow.webContents.send('signin:reason', reason);
      accountEvents.once('signed-in', () => resolve());
      return;
    }
    const win = new BrowserWindow({
      width: 980,
      height: 640,
      minWidth: 760,
      minHeight: 560,
      show: false,
      resizable: true,
      title: 'Sign in to Muvance Browser',
      icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
      backgroundColor: '#040b13',
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#93b6c7', height: 40 },
      webPreferences: {
        preload: UI_PRELOAD,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    signInWindow = win;
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('did-finish-load', () => win.webContents.send('signin:reason', reason));
    win.once('ready-to-show', () => win.show());
    void win.loadURL(SIGNIN_UI_URL);

    let done = false;
    accountEvents.once('signed-in', () => {
      done = true;
      resolve();
      if (!win.isDestroyed()) win.close();
    });
    win.on('closed', () => {
      signInWindow = null;
      // Closing the sign-in window without signing in quits the browser.
      if (!done) app.quit();
    });
  });
}

/** Called from the sign-in window. */
export async function signInFromWindow(identifier: string, password: string) {
  const result = await signIn(identifier, password);
  if (result.ok && !result.me.mustChangePassword) accountEvents.emit('signed-in');
  return result;
}

function startRechecks(): void {
  if (recheckTimer) clearInterval(recheckTimer);
  recheckTimer = setInterval(async () => {
    const check = await verify();
    if (check === 'signed-out') {
      clearSignIn();
      await lock('You were signed out of your Muvance account. Sign in again to keep browsing.');
    }
  }, RECHECK_MS);
}

/**
 * Resolves once a valid Muvance account is signed in, showing the sign-in window if needed.
 * Without a connection, a sign-in confirmed in the last 7 days is accepted.
 */
export async function ensureSignedIn(): Promise<void> {
  const check = await verify();
  const fresh = Date.now() - store.get().verifiedAt < OFFLINE_GRACE_MS;
  const me = store.get().me;
  const ok = (check === 'ok' || (check === 'offline' && fresh)) && me && !me.mustChangePassword;
  if (!ok) {
    let reason: string | null = null;
    if (check === 'signed-out' && store.get().token) {
      clearSignIn();
      reason =
        'Your sign-in ended (signed out everywhere, or the account was changed). Please sign in again.';
    } else if (check === 'offline' && store.get().token) {
      reason =
        "You've been offline for more than 7 days. Connect to the internet and sign in again.";
    }
    await showSignInWindow(reason);
  }
  startRechecks();
}

/** Closes every browser window and shows the sign-in window; resolves after signing in again. */
export async function lock(reason: string | null): Promise<void> {
  if (locking) return;
  locking = true;
  accountEvents.emit('locked', reason);
  try {
    // Windows close here; the window manager keeps their tabs for after the next sign-in.
    for (const w of BrowserWindow.getAllWindows()) {
      if (!isSignInWindow(w.webContents)) w.close();
    }
    const waiting = showSignInWindow(reason);
    locking = false;
    await waiting;
  } finally {
    locking = false;
  }
  startRechecks();
  accountEvents.emit('unlocked');
}

/** After setting a password on the accounts site: checks again and continues if all is well. */
export async function continueAfterPasswordChange(): Promise<{ ok: boolean; message?: string }> {
  const check = await verify();
  const me = store.get().me;
  if (check === 'offline') return { ok: false, message: "Can't reach the Muvance account server." };
  if (check === 'signed-out' || !me) {
    clearSignIn();
    return { ok: false, message: 'Please sign in again with your new password.' };
  }
  if (me.mustChangePassword) {
    return {
      ok: false,
      message: 'Your account still needs its own password. Set it, then try again.',
    };
  }
  accountEvents.emit('signed-in');
  return { ok: true };
}

/** Signs out on this PC, closes the windows and shows the sign-in screen. */
export async function signOutAndLock(
  reason = 'You signed out. Sign in to keep browsing.',
): Promise<void> {
  await signOut();
  await lock(reason);
}

/** True when browsing is allowed: signed in and no sign-in window up. */
export function isUnlocked(): boolean {
  return !!currentAccount() && !(signInWindow && !signInWindow.isDestroyed());
}

export function focusSignInWindow(): void {
  if (signInWindow && !signInWindow.isDestroyed()) {
    if (signInWindow.isMinimized()) signInWindow.restore();
    signInWindow.focus();
  }
}

// ---- Single sign-on: the Muvance web session in the browser's cookie jar ---------------------

const WEB_COOKIE = 'muvance_account';

/** Fetch to the accounts API with this browser's sign-in. Null when signed out or offline. */
export async function accountFetch(path: string, init: RequestInit = {}): Promise<Response | null> {
  const token = readToken();
  if (!token) return null;
  try {
    return await net.fetch(`${ACCOUNTS_URL}/api${path}`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
      cache: 'no-store',
    } as RequestInit);
  } catch {
    return null;
  }
}

/**
 * Makes sure the browser holds a Muvance web session, so Admin, Mail, Chat and Meet open signed
 * in. Asks the server for one when it is missing or about to expire.
 */
export async function ensureWebSession(): Promise<void> {
  const me = currentAccount();
  if (!me || me.mustChangePassword) return;
  const jar = session.defaultSession.cookies;
  const existing = (await jar.get({ url: `${ACCOUNTS_URL}/`, name: WEB_COOKIE }))[0];
  const dayFromNow = Date.now() / 1000 + 24 * 60 * 60;
  if (existing && (existing.expirationDate ?? 0) > dayFromNow) return;

  const res = await accountFetch('/auth/browser/web-session', { method: 'POST' });
  if (!res?.ok) return;
  const body = (await res.json()) as {
    name: string;
    value: string;
    expiresAt: string;
    domain: string | null;
  };
  const secure = ACCOUNTS_URL.startsWith('https:');
  await jar
    .set({
      url: `${ACCOUNTS_URL}/`,
      name: body.name,
      value: body.value,
      ...(body.domain && { domain: `.${body.domain}` }),
      path: '/',
      secure,
      httpOnly: true,
      sameSite: 'strict',
      expirationDate: Math.floor(Date.parse(body.expiresAt) / 1000),
    })
    .catch(() => {});
}

async function removeWebSession(): Promise<void> {
  const jar = session.defaultSession.cookies;
  for (const cookie of await jar.get({ name: WEB_COOKIE })) {
    const host = (cookie.domain ?? '').replace(/^\./, '');
    await jar
      .remove(`${cookie.secure ? 'https' : 'http'}://${host}${cookie.path ?? '/'}`, WEB_COOKIE)
      .catch(() => {});
  }
}
