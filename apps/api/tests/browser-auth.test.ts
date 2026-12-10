import { muvanceExtensionId } from '@muvance/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { collections } from '@/db/client';
import { PASSWORD, app, createUser } from './helpers';

async function browserLogin(identifier: string, password = PASSWORD) {
  return request(app)
    .post('/api/auth/browser/login')
    .send({ identifier, password, device: 'Office PC' });
}

describe('Muvance Browser sign-in', () => {
  it('returns a token (no cookie) that works on the browser routes', async () => {
    const user = await createUser('member');
    const res = await browserLogin(user.email!);
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(typeof res.body.token).toBe('string');
    expect(res.body.me).toMatchObject({ email: user.email });

    const me = await request(app)
      .get('/api/auth/browser/me')
      .set('Authorization', `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(user.email);

    const session = await collections.sessions().findOne({ userId: user._id });
    expect(session).toMatchObject({ kind: 'browser', device: 'Office PC' });
    // Kept encrypted (never in plain text) so single sign-on can open Mail and Chat.
    expect(typeof session?.passwordEnc).toBe('string');
    expect(session?.passwordEnc).not.toContain(PASSWORD);
  });

  it('accepts the Muvance extension on the browser routes only, and no other extension', async () => {
    const user = await createUser('member');
    const post = (path: string, origin: string) =>
      request(app)
        .post(path)
        .set('Origin', origin)
        .send({ identifier: user.email, password: PASSWORD });
    const ours = `chrome-extension://${muvanceExtensionId}`;
    expect((await post('/api/auth/browser/login', ours)).status).toBe(200);
    expect((await post('/api/auth/login', ours)).status).toBe(403);
    const other = `chrome-extension://${'a'.repeat(32)}`;
    expect((await post('/api/auth/browser/login', other)).status).toBe(403);
  });

  it('rejects wrong passwords and disabled accounts', async () => {
    const user = await createUser('member');
    expect((await browserLogin(user.email!, 'wrong-password-123')).status).toBe(401);
    const disabled = await createUser('member', { status: 'disabled' });
    expect((await browserLogin(disabled.email!)).status).toBe(403);
  });

  it('does not accept the browser token as the web cookie', async () => {
    const user = await createUser('member');
    const { token } = (await browserLogin(user.email!)).body;
    const asCookie = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `muvance_account=${token}`);
    expect(asCookie.status).toBe(401);
  });

  it('signs out, and is ended by disabling the person', async () => {
    const user = await createUser('member');
    const first = (await browserLogin(user.email!)).body.token;
    const logout = await request(app)
      .post('/api/auth/browser/logout')
      .set('Authorization', `Bearer ${first}`);
    expect(logout.status).toBe(204);
    const afterLogout = await request(app)
      .get('/api/auth/browser/me')
      .set('Authorization', `Bearer ${first}`);
    expect(afterLogout.status).toBe(401);

    const second = (await browserLogin(user.email!)).body.token;
    await collections.users().updateOne({ _id: user._id }, { $set: { status: 'disabled' } });
    const afterDisable = await request(app)
      .get('/api/auth/browser/me')
      .set('Authorization', `Bearer ${second}`);
    expect(afterDisable.status).toBe(401);
  });

  it('lists the Muvance tools for the home page, only the ones the person can use', async () => {
    const user = await createUser('member');
    await collections
      .users()
      .updateOne(
        { _id: user._id },
        { $set: { apps: { admin: false, mail: true, chat: true, meet: false } } },
      );
    const { token } = (await browserLogin(user.email!)).body;
    const res = await request(app)
      .get('/api/auth/browser/apps')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const ids = res.body.map((a: { id: string }) => a.id);
    expect(ids).toEqual(['mail', 'chat', 'todo', 'academy', 'accounts', 'website']);
    expect(res.body[0]).toMatchObject({ name: 'Mail', icon: 'mail' });
    expect(res.body[0].url).toMatch(/^https?:\/\//);
    expect((await request(app).get('/api/auth/browser/apps')).status).toBe(401);
  });

  it('requires a well-formed bearer token', async () => {
    expect((await request(app).get('/api/auth/browser/me')).status).toBe(401);
    const bad = await request(app).get('/api/auth/browser/me').set('Authorization', 'Bearer x');
    expect(bad.status).toBe(401);
  });
});
