import { cookies } from 'next/headers';
import { ACCOUNT_COOKIE, accountsUrl, signOutMuvance } from '@/lib/muvance-account';

export const dynamic = 'force-dynamic';

/** Signs out of the Muvance account (every Muvance app), then shows the Muvance sign-in. */
export async function POST() {
  const token = (await cookies()).get(ACCOUNT_COOKIE)?.value;
  const clear = await signOutMuvance(token);
  const res = new Response(null, { status: 303, headers: { Location: `${accountsUrl()}/` } });
  if (clear) res.headers.append('Set-Cookie', clear);
  return res;
}
