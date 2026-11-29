import { ObjectId } from 'mongodb';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { collections } from '@/db/client';
import { monitoringService } from '@/modules/monitoring/monitoring.service';
import { dayOf, workWindow } from '@/modules/monitoring/schedule';
import { PASSWORD, app, createUser, signedIn } from './helpers';

const MIN = 60_000;

async function browserToken(email: string) {
  const res = await request(app)
    .post('/api/auth/browser/login')
    .send({ identifier: email, password: PASSWORD, device: 'Test PC' });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

let seq = 0;
const seg = (
  start: number,
  minutes: number,
  state: string,
  url: string | null = null,
  title: string | null = null,
) => ({
  id: `seg-${++seq}-${Math.random().toString(36).slice(2, 10)}`,
  start: new Date(start).toISOString(),
  end: new Date(start + minutes * MIN).toISOString(),
  state,
  url,
  title,
});

describe('work activity monitoring', () => {
  it('gives the browser its settings and stores its segments (query strings removed)', async () => {
    const member = await createUser('member');
    const token = await browserToken(member.email!);
    const config = await request(app)
      .get('/api/activity/browser/config')
      .set('Authorization', `Bearer ${token}`);
    expect(config.status).toBe(200);
    expect(config.body).toMatchObject({
      monitored: true,
      start: '11:00',
      end: '19:00',
      idleMinutes: 5,
    });

    const now = Date.now() - 10 * MIN;
    const upload = await request(app)
      .post('/api/activity/browser/segments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        segments: [
          seg(now, 2, 'active', 'https://www.youtube.com/watch?v=abc&t=1', 'Funny video'),
          seg(now + 2 * MIN, 1, 'idle'),
        ],
      });
    expect(upload.status).toBe(200);
    expect(upload.body.stored).toBe(2);
    const stored = await collections.workSegments().find({ userId: member._id }).toArray();
    expect(stored.find((s) => s.state === 'active')).toMatchObject({
      domain: 'youtube.com',
      url: 'https://www.youtube.com/watch',
      title: 'Funny video',
    });
    expect(stored.find((s) => s.state === 'idle')?.url).toBeNull();
  });

  it('does not count a re-sent segment twice', async () => {
    const member = await createUser('member');
    const token = await browserToken(member.email!);
    const s = seg(Date.now() - 5 * MIN, 1, 'active', 'https://muvance.com/', 'Muvance');
    for (let i = 0; i < 2; i++) {
      await request(app)
        .post('/api/activity/browser/segments')
        .set('Authorization', `Bearer ${token}`)
        .send({ segments: [s] });
    }
    expect(await collections.workSegments().countDocuments({ userId: member._id })).toBe(1);
  });

  it('does not monitor the owner', async () => {
    const owner = await createUser('owner');
    const token = await browserToken(owner.email!);
    const config = await request(app)
      .get('/api/activity/browser/config')
      .set('Authorization', `Bearer ${token}`);
    expect(config.body.monitored).toBe(false);
  });

  it('lets only managers (activity:view) see activity', async () => {
    const { agent: memberAgent } = await signedIn('member');
    expect((await memberAgent.get('/api/activity/overview')).status).toBe(403);
    const { agent: adminAgent } = await signedIn('admin');
    const res = await adminAgent.get('/api/activity/overview');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('summarises a day and raises alerts for idle time and non-work sites', async () => {
    const member = await createUser('member');
    const settings = await monitoringService.getSettings();
    const day = '2026-06-01';
    const { start } = workWindow(day, settings);
    await collections.workSegments().insertMany(
      [
        seg(start, 60, 'active', 'https://adsmanager.facebook.com/x', 'Ads Manager'),
        seg(start + 60 * MIN, 40, 'idle'),
        seg(start + 100 * MIN, 45, 'active', 'https://www.netflix.com/browse', 'Netflix'),
        seg(start + 145 * MIN, 30, 'other-app'),
      ].map((s) => ({
        _id: new ObjectId(),
        userId: member._id,
        clientId: s.id,
        day,
        start: new Date(s.start),
        end: new Date(s.end),
        state: s.state as 'active',
        domain: s.url ? new URL(s.url).hostname.replace(/^www\./, '') : null,
        url: s.url,
        title: s.title,
        device: 'Test PC',
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * MIN),
      })),
    );

    // As if the alert job ran at 2:00 PM that day.
    await monitoringService.run(start + 180 * MIN);
    const alerts = await collections.workAlerts().find({ userId: member._id }).toArray();
    const types = alerts.map((a) => a.type).sort();
    expect(types).toContain('idle');
    expect(types).toContain('not-work-sites');

    const { agent } = await signedIn('admin');
    const detail = await agent.get(`/api/activity/people/${member._id.toHexString()}?day=${day}`);
    expect(detail.status).toBe(200);
    expect(detail.body.seconds.active).toBe(105 * 60);
    expect(detail.body.seconds.idle).toBe(40 * 60);
    expect(detail.body.seconds['other-app']).toBe(30 * 60);
    expect(detail.body.sites.map((s: { domain: string }) => s.domain)).toEqual([
      'adsmanager.facebook.com',
      'netflix.com',
    ]);
    expect(detail.body.sites[0].category).toBe('work');
    expect(detail.body.sites[1].category).toBe('not-work');
    expect(detail.body.notWorkSeconds).toBe(45 * 60);
    expect(dayOf(start)).toBe(day);
  });

  it('flags a late start, and someone who never started', async () => {
    const late = await createUser('member');
    const absent = await createUser('member');
    const settings = await monitoringService.getSettings();
    const day = '2026-06-02';
    const { start } = workWindow(day, settings);
    const s = seg(start + 90 * MIN, 30, 'active', 'https://muvance.com/', 'Muvance');
    await collections.workSegments().insertOne({
      _id: new ObjectId(),
      userId: late._id,
      clientId: s.id,
      day,
      start: new Date(s.start),
      end: new Date(s.end),
      state: 'active',
      domain: 'muvance.com',
      url: s.url,
      title: s.title,
      device: 'Test PC',
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * MIN),
    });
    await monitoringService.run(start + 125 * MIN);
    const lateAlert = await collections
      .workAlerts()
      .findOne({ userId: late._id, type: 'late-start' });
    expect(lateAlert?.message).toMatch(/started work late/);
    const absentAlert = await collections
      .workAlerts()
      .findOne({ userId: absent._id, type: 'late-start' });
    expect(absentAlert?.message).toMatch(/hasn't started work yet/);
  });

  it('saves settings (managers only) and validates them', async () => {
    const { agent } = await signedIn('admin');
    const current = (await agent.get('/api/activity/settings')).body;
    const bad = await agent.put('/api/activity/settings').send({ ...current, start: '20:00' });
    expect(bad.status).toBe(400);
    const ok = await agent.put('/api/activity/settings').send({
      ...current,
      idleMinutes: 7,
      sites: { ...current.sites, 'WWW.YouTube.com': 'not-work' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.idleMinutes).toBe(7);
    expect(ok.body.sites['youtube.com']).toBe('not-work');
  });
});

describe('single sign-on from Muvance Browser', () => {
  it('gives the browser a web session that works on every app, and ends it on sign-out', async () => {
    const member = await createUser('member');
    const token = await browserToken(member.email!);
    const web = await request(app)
      .post('/api/auth/browser/web-session')
      .set('Authorization', `Bearer ${token}`);
    expect(web.status).toBe(200);
    expect(web.body.name).toBe('muvance_account');

    const cookie = `muvance_account=${web.body.value}`;
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(200);

    await request(app).post('/api/auth/browser/logout').set('Authorization', `Bearer ${token}`);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
  });
});
