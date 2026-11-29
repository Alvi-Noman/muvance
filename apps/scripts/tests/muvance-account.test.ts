import { afterEach, describe, expect, it, vi } from 'vitest';

let cookie: string | undefined;
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'muvance_account' && cookie ? { value: cookie } : undefined),
  }),
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

import { getCtx, requireCtx } from '@/lib/session';

const me = (id: string, role: string, extra: object = {}) => ({
  id,
  name: `Person ${id}`,
  email: `${id}@muvance.com`,
  username: null,
  role,
  status: 'active',
  mustChangePassword: false,
  avatarUrl: null,
  ...extra,
});

function answer(byToken: Record<string, object | null>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: { headers: Record<string, string> }) => {
      const token = decodeURIComponent(init.headers.Cookie!.split('=')[1]!);
      const body = byToken[token];
      return body
        ? new Response(JSON.stringify(body), { status: 200 })
        : new Response('{}', { status: 401 });
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('Muvance account sign-in', () => {
  it('a Muvance admin joins the Muvance workspace as owner', async () => {
    answer({ 'tok-admin': me('a1', 'admin') });
    cookie = 'tok-admin';
    const ctx = await getCtx();
    expect(ctx).toMatchObject({ workspaceId: 'muvance', workspaceName: 'Muvance', role: 'owner' });
    expect(ctx?.userId).toBe('mv_a1');
  });

  it('a Muvance member joins the same workspace as strategist', async () => {
    answer({ 'tok-member': me('m1', 'member') });
    cookie = 'tok-member';
    expect(await getCtx()).toMatchObject({ workspaceId: 'muvance', role: 'strategist' });
  });

  it('no cookie, an expired session, or a starting password: back to the Muvance sign-in', async () => {
    answer({ 'tok-new': me('n1', 'member', { mustChangePassword: true }) });
    cookie = undefined;
    expect(await getCtx()).toBeNull();
    cookie = 'tok-expired';
    expect(await getCtx()).toBeNull();
    cookie = 'tok-new';
    await expect(requireCtx()).rejects.toThrow(/redirect:.*continue=/);
  });
});
