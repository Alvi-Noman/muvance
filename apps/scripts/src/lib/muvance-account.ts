/**
 * Muvance accounts: one sign-in for every Muvance app. The account cookie is set by
 * accounts.muvance.com for the whole domain, and the Muvance API says whose it is.
 */

export const ACCOUNT_COOKIE = 'muvance_account';

export type MuvanceMe = {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  role: 'owner' | 'admin' | 'member' | 'viewer';
  status: string;
  mustChangePassword: boolean;
  avatarUrl: string | null;
};

const apiUrl = () => (process.env.MUVANCE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export function accountsUrl() {
  return (process.env.ACCOUNTS_URL ?? 'http://localhost:5178').replace(/\/$/, '');
}

/** The Muvance sign-in page, coming back to `continueTo` afterwards. */
export function signInUrl(continueTo?: string) {
  const app = (process.env.APP_URL ?? 'http://localhost:3100').replace(/\/$/, '');
  const url = new URL(`${accountsUrl()}/`);
  url.searchParams.set('continue', continueTo ?? `${app}/`);
  return url.toString();
}

// Checking with the API on every request would be slow: remember answers for a minute.
const cache = new Map<string, { me: MuvanceMe | null; at: number }>();
const TTL_MS = 60_000;

export async function fetchMuvanceMe(token: string | undefined): Promise<MuvanceMe | null> {
  if (!token) return null;
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.me;
  let me: MuvanceMe | null = null;
  try {
    const res = await fetch(`${apiUrl()}/api/auth/me`, {
      headers: {
        Cookie: `${ACCOUNT_COOKIE}=${encodeURIComponent(token)}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) me = (await res.json()) as MuvanceMe;
    else if (res.status !== 401) throw new Error(`Muvance accounts answered ${res.status}`);
  } catch (err) {
    // Don't sign people out because the API hiccuped: reuse a recent answer if there is one.
    if (hit?.me) return hit.me;
    throw err;
  }
  if (me && (me.status !== 'active' || me.mustChangePassword)) me = null;
  cache.set(token, { me, at: Date.now() });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return me;
}

/** Signs out of every Muvance app (the cookie is shared). Returns the API's cookie-clearing header. */
export async function signOutMuvance(token: string | undefined) {
  if (!token) return null;
  cache.delete(token);
  const res = await fetch(`${apiUrl()}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Cookie: `${ACCOUNT_COOKIE}=${encodeURIComponent(token)}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return res?.headers.get('set-cookie') ?? null;
}
