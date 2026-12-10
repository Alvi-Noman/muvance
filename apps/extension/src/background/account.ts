import { ACCOUNTS_URL } from '../lib/config';
import type { AccountInfo, Result } from '../lib/types';
import { stored } from './store';

/**
 * The Muvance account signed in to this Chrome profile. Uses the same API as Muvance Browser: a
 * token for the extension, and a normal web session so Admin, Mail, Chat and Meet open signed in.
 */

/** How long browsing keeps working without reaching the server. */
const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60_000;
const WEB_COOKIE = 'muvance_account';

interface StoredAccount {
  token: string | null;
  me: AccountInfo | null;
  /** Last time the server confirmed the sign-in. */
  verifiedAt: number;
  lastUserId: string | null;
  /** Why the person has to sign in again, for the sign-in page. */
  lockReason: string | null;
}

const store = stored<StoredAccount>('account', {
  token: null,
  me: null,
  verifiedAt: 0,
  lastUserId: null,
  lockReason: null,
});

export const account = () => store.get();

export const isUnlocked = (a: StoredAccount) => !!a.token && !!a.me && !a.me.mustChangePassword;

async function request(
  path: string,
  token: string | null,
  init: RequestInit = {},
): Promise<Response | null> {
  try {
    return await fetch(`${ACCOUNTS_URL}/api${path}`, {
      ...init,
      headers: {
        ...(init.body != null && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return null;
  }
}

/** A request to the accounts API as this person. Null when signed out or offline. */
export async function accountFetch(path: string, init: RequestInit = {}): Promise<Response | null> {
  const { token } = await store.get();
  return token ? request(path, token, init) : null;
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
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return (
    body?.error?.message ??
    `The Muvance account server answered ${res.status}. Try again in a moment.`
  );
}

/** Signs in. `switched` is true when someone else used this Chrome profile before. */
export async function signIn(
  identifier: string,
  password: string,
): Promise<{ ok: true; switched: boolean } | Extract<Result, { ok: false }>> {
  const res = await request('/auth/browser/login', null, {
    method: 'POST',
    body: JSON.stringify({ identifier, password, device: 'Chrome with Muvance' }),
  });
  if (!res) {
    return { ok: false, message: "Can't reach the Muvance account server. Check your connection." };
  }
  if (!res.ok) return { ok: false, message: await errorMessage(res) };
  const body = (await res.json()) as { token: string; me: Record<string, unknown> };
  const me = toInfo(body.me);
  const { lastUserId } = await store.get();
  await store.set({
    token: body.token,
    me,
    verifiedAt: Date.now(),
    lastUserId: me.id,
    lockReason: null,
  });
  return { ok: true, switched: !!lastUserId && lastUserId !== me.id };
}

/** Asks the server whether the sign-in is still valid. */
export async function verify(): Promise<'ok' | 'signed-out' | 'offline'> {
  const { token, verifiedAt } = await store.get();
  if (!token) return 'signed-out';
  const res = await request('/auth/browser/me', token);
  if (res?.status === 401 || res?.status === 403) return 'signed-out';
  if (!res?.ok) return Date.now() - verifiedAt > OFFLINE_GRACE_MS ? 'signed-out' : 'offline';
  const me = toInfo((await res.json()) as Record<string, unknown>);
  await store.update((s) => ({ ...s, me, verifiedAt: Date.now() }));
  return 'ok';
}

/** Forgets the sign-in here and ends it, with its web sessions, on the server. */
export async function signOut(reason: string | null): Promise<void> {
  const { token } = await store.get();
  await store.update((s) => ({ ...s, token: null, me: null, verifiedAt: 0, lockReason: reason }));
  await chrome.cookies.remove({ url: `${ACCOUNTS_URL}/`, name: WEB_COOKIE }).catch(() => {});
  if (token) await request('/auth/browser/logout', token, { method: 'POST' });
}

/** Single sign-on: makes sure Chrome holds a Muvance web session that isn't about to expire. */
export async function ensureWebSession(): Promise<void> {
  if (!isUnlocked(await store.get())) return;
  const url = `${ACCOUNTS_URL}/`;
  const existing = await chrome.cookies.get({ url, name: WEB_COOKIE });
  if (existing && (existing.expirationDate ?? 0) > Date.now() / 1000 + 24 * 60 * 60) return;
  const res = await accountFetch('/auth/browser/web-session', { method: 'POST' });
  if (!res?.ok) return;
  const body = (await res.json()) as {
    name: string;
    value: string;
    expiresAt: string;
    domain: string | null;
  };
  await chrome.cookies.set({
    url,
    name: body.name,
    value: body.value,
    ...(body.domain && { domain: `.${body.domain}` }),
    path: '/',
    secure: ACCOUNTS_URL.startsWith('https:'),
    httpOnly: true,
    sameSite: 'strict',
    expirationDate: Math.floor(Date.parse(body.expiresAt) / 1000),
  });
}
