import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TodoActivityDto, TodoCrmDto, TodoSyncResultDto } from '@muvance/shared';
import { collections } from '@/db/client';
import { nextOccurrence, todoPushTransport, todoService } from '@/modules/todo/todo.service';
import request from 'supertest';
import { app, signedIn } from './helpers';

let n = 0;
const uid = (prefix: string) => `${prefix}-${Date.now()}-${++n}-abcdef`;
const at = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString();

function board(ownerId: string, over: Record<string, unknown> = {}) {
  return {
    id: uid('board'),
    ownerId,
    name: 'Shoe Lab',
    color: 'blue',
    note: '',
    position: 1,
    deleted: false,
    updatedAt: at(0),
    ...over,
  };
}

function item(boardId: string, over: Record<string, unknown> = {}) {
  return {
    id: uid('item'),
    boardId,
    title: 'Send weekly report',
    notes: '',
    done: false,
    doneAt: null,
    priority: 0,
    dueAt: null,
    allDay: false,
    repeat: 'none',
    subtasks: [],
    position: 1,
    deleted: false,
    createdAt: at(0),
    updatedAt: at(0),
    ...over,
  };
}

describe('to-do sync', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stores offline changes, answers with changes since the cursor, and keeps the newer edit', async () => {
    const { agent, user } = await signedIn('member');
    const me = user._id.toHexString();
    const b = board(me);
    const t = item(b.id);

    const first = (
      await agent.post('/api/todo/sync').send({ cursor: null, boards: [b], items: [t] })
    ).body as TodoSyncResultDto;
    expect(first.full).toBe(true);
    expect(first.boards.map((x) => x.id)).toEqual([b.id]);
    expect(first.items[0]).toMatchObject({ id: t.id, ownerId: me, title: 'Send weekly report' });
    expect(first.canSeeTeam).toBe(false);

    // An older edit from another device loses; the server's copy comes back.
    const old = await agent.post('/api/todo/sync').send({
      cursor: first.cursor,
      items: [{ ...t, title: 'Old title', updatedAt: at(-60_000) }],
    });
    expect(old.body.items.find((x: { id: string }) => x.id === t.id).title).toBe(
      'Send weekly report',
    );

    // A newer one wins.
    const res = (
      await agent.post('/api/todo/sync').send({
        cursor: first.cursor,
        items: [{ ...t, done: true, doneAt: at(1000), updatedAt: at(1000) }],
      })
    ).body as TodoSyncResultDto;
    expect(res.full).toBe(false);
    expect(res.items.find((x) => x.id === t.id)).toMatchObject({ done: true });
  });

  it('keeps boards private, except to managers', async () => {
    const a = await signedIn('member');
    const b = await signedIn('member');
    const boss = await signedIn('owner');
    const mine = board(a.user._id.toHexString());
    await a.agent.post('/api/todo/sync').send({ cursor: null, boards: [mine], items: [] });

    // Someone else can't see it, write to it, or make a board for someone else.
    const other = (
      await b.agent.post('/api/todo/sync').send({
        cursor: null,
        boards: [board(a.user._id.toHexString())],
        items: [item(mine.id)],
      })
    ).body as TodoSyncResultDto;
    expect(other.boards).toEqual([]);
    expect(other.items).toEqual([]);
    expect(await collections.todoItems().countDocuments({ boardId: mine.id })).toBe(0);

    // A manager sees the team and can add a task to a teammate's board (it stays theirs).
    const task = item(mine.id, { title: 'Check ad account access' });
    const view = (await boss.agent.post('/api/todo/sync').send({ cursor: null, items: [task] }))
      .body as TodoSyncResultDto;
    expect(view.canSeeTeam).toBe(true);
    expect(view.boards.map((x) => x.id)).toContain(mine.id);
    expect(view.items.find((x) => x.id === task.id)?.ownerId).toBe(a.user._id.toHexString());
    expect(view.people.length).toBeGreaterThanOrEqual(3);
  });

  it('sends a reminder once for each time, to the board owner', async () => {
    const send = vi.spyOn(todoPushTransport, 'send').mockResolvedValue(true);
    const { agent, user } = await signedIn('member');
    const b = board(user._id.toHexString(), { name: 'Glow Skincare' });
    const due = item(b.id, { title: 'Call about the new offer', dueAt: at(-30_000) });
    const later = item(b.id, { title: 'Later', dueAt: at(60 * 60_000) });
    const dated = item(b.id, { title: 'Date only', dueAt: at(-30_000), allDay: true });
    await agent
      .post('/api/todo/sync')
      .send({ cursor: null, boards: [b], items: [due, later, dated] });
    await agent.post('/api/todo/push/subscribe').send({
      endpoint: `https://push.example.com/${uid('sub')}`,
      keys: { p256dh: 'p', auth: 'a' },
    });

    await todoService.sendDueReminders();
    await todoService.sendDueReminders();
    const mineSent = send.mock.calls.filter(([, p]) => p.boardId === b.id);
    expect(mineSent).toHaveLength(1);
    expect(mineSent[0]![1]).toMatchObject({ title: 'Call about the new offer', itemId: due.id });
    expect(mineSent[0]![1].body).toContain('Glow Skincare');

    // Snoozed to a new time: it reminds again when that comes.
    await agent.post('/api/todo/sync').send({
      cursor: 0,
      items: [{ ...due, dueAt: at(-1000), updatedAt: at(5000) }],
    });
    await todoService.sendDueReminders();
    expect(send.mock.calls.filter(([, p]) => p.boardId === b.id)).toHaveLength(2);
  });

  it('needs a Muvance sign-in', async () => {
    expect((await request(app).post('/api/todo/sync').send({ cursor: null })).status).toBe(401);
  });
});

describe('to-do roles, ringing tasks and the CRM box', () => {
  it('saves your role, and a manager can set a teammate’s', async () => {
    const { agent, user } = await signedIn('member');
    const boss = await signedIn('owner');
    let res = (await agent.post('/api/todo/sync').send({ cursor: null })).body as TodoSyncResultDto;
    expect(res.jobRole).toBeNull();

    expect((await agent.post('/api/todo/role').send({ jobRole: 'bde' })).status).toBe(204);
    res = (await agent.post('/api/todo/sync').send({ cursor: null })).body as TodoSyncResultDto;
    expect(res.jobRole).toBe('bde');

    // Someone else's role: managers only.
    const other = await signedIn('member');
    expect(
      (
        await other.agent
          .post('/api/todo/role')
          .send({ jobRole: 'digital_marketer', userId: user._id.toHexString() })
      ).status,
    ).toBe(403);
    expect(
      (
        await boss.agent
          .post('/api/todo/role')
          .send({ jobRole: 'digital_marketer', userId: user._id.toHexString() })
      ).status,
    ).toBe(204);
    const team = (await boss.agent.post('/api/todo/sync').send({ cursor: null }))
      .body as TodoSyncResultDto;
    expect(team.people.find((p) => p.id === user._id.toHexString())?.jobRole).toBe(
      'digital_marketer',
    );
  });

  it('keeps a task’s ring setting', async () => {
    const { agent, user } = await signedIn('member');
    const b = board(user._id.toHexString());
    const t = item(b.id, { ring: true, dueAt: at(60_000) });
    const res = (await agent.post('/api/todo/sync').send({ cursor: null, boards: [b], items: [t] }))
      .body as TodoSyncResultDto;
    expect(res.items.find((i) => i.id === t.id)?.ring).toBe(true);
  });

  it('shows a BDE their CRM follow-ups for today, read-only', async () => {
    const { agent } = await signedIn('member');
    const id = (await agent.post('/api/leads').send({ name: 'Karim', phone: '01799000001' })).body
      .id as string;
    await agent.post(`/api/leads/${id}/activities`).send({
      type: 'call',
      outcome: 'call_back',
      body: 'Busy',
      followUp: { dueAt: at(2 * 60 * 60_000), note: 'After 4 PM' },
    });
    const crm = (await agent.get('/api/todo/crm')).body as TodoCrmDto;
    expect(crm.available).toBe(true);
    expect(crm.followUps).toHaveLength(1);
    expect(crm.followUps[0]).toMatchObject({ leadId: id, leadName: 'Karim', note: 'After 4 PM' });
  });
});

describe('daily activity', () => {
  /** Today in Dhaka time, as "2026-12-08". */
  const today = () => new Date(Date.now() + 6 * 60 * 60_000).toISOString().slice(0, 10);

  it('lists ticked tasks (each time for repeating ones) and CRM calls, by person', async () => {
    const { agent, user } = await signedIn('member');
    const me = user._id.toHexString();
    const b = board(me, { name: 'Shoe Lab' });
    const done = item(b.id, { title: 'Launch combo ad', done: true, doneAt: at(-1000) });
    const weekly = item(b.id, {
      title: 'Weekly report',
      repeat: 'weekly',
      dueAt: at(7 * 86_400_000),
      doneLog: [at(-2000)],
    });
    const open = item(b.id, { title: 'Not done yet' });
    await agent
      .post('/api/todo/sync')
      .send({ cursor: null, boards: [b], items: [done, weekly, open] });

    const id = (await agent.post('/api/leads').send({ name: 'Karim', phone: '01799000002' })).body
      .id as string;
    await agent
      .post(`/api/leads/${id}/activities`)
      .send({ type: 'call', outcome: 'connected', body: 'Wants a proposal by Sunday' });
    await agent
      .post(`/api/leads/${id}/activities`)
      .send({ type: 'note', body: 'Prefers WhatsApp\nAfter 6 PM' });

    const res = (await agent.get(`/api/todo/activity?from=${today()}&to=${today()}`))
      .body as TodoActivityDto;
    expect(res.people.map((p) => p.id)).toEqual([me]);
    const titles = res.entries.map((e) => e.title);
    expect(titles).toContain('Launch combo ad');
    expect(titles).toContain('Weekly report');
    expect(titles).not.toContain('Not done yet');
    expect(res.entries.find((e) => e.kind === 'task')?.client).toBe('Shoe Lab');
    expect(res.entries.find((e) => e.kind === 'call')).toMatchObject({
      title: 'Talked to them',
      detail: 'Wants a proposal by Sunday',
      outcome: 'connected',
      client: 'Karim',
      leadId: id,
    });
    expect(res.entries.find((e) => e.kind === 'note')).toMatchObject({
      title: 'Prefers WhatsApp',
      detail: 'After 6 PM',
    });
  });

  it('shows people only their own, and managers anyone’s', async () => {
    const { agent, user } = await signedIn('member');
    const other = await signedIn('member');
    const boss = await signedIn('owner');
    const q = `from=${today()}&to=${today()}`;
    expect((await other.agent.get(`/api/todo/activity?${q}&userId=${user._id}`)).status).toBe(403);
    expect((await other.agent.get(`/api/todo/activity?${q}&userId=all`)).status).toBe(403);
    expect((await boss.agent.get(`/api/todo/activity?${q}&userId=${user._id}`)).status).toBe(200);
    const all = (await boss.agent.get(`/api/todo/activity?${q}&userId=all`))
      .body as TodoActivityDto;
    expect(all.people.length).toBeGreaterThanOrEqual(3);
    expect((await agent.get('/api/todo/activity?from=2026-12-08&to=2026-01-01')).status).toBe(400);
  });
});

describe('reminder buttons with the app closed', () => {
  it('ticks a task off, moves a repeating one on, and snoozes', async () => {
    const { agent, user } = await signedIn('member');
    const b = board(user._id.toHexString());
    const once = item(b.id, { dueAt: at(-60_000) });
    const daily = item(b.id, { title: 'Check ads', repeat: 'daily', dueAt: at(-60_000) });
    await agent.post('/api/todo/sync').send({ cursor: null, boards: [b], items: [once, daily] });

    expect((await agent.post(`/api/todo/items/${once.id}/done`)).status).toBe(204);
    expect((await agent.post(`/api/todo/items/${daily.id}/done`)).status).toBe(204);
    expect((await agent.post(`/api/todo/items/${daily.id}/nope`)).status).toBe(404);
    let res = (await agent.post('/api/todo/sync').send({ cursor: null })).body as TodoSyncResultDto;
    const byId = (id: string) => res.items.find((i) => i.id === id)!;
    expect(byId(once.id).done).toBe(true);
    expect(byId(daily.id).done).toBe(false);
    expect(byId(daily.id).doneLog).toHaveLength(1);
    expect(new Date(byId(daily.id).dueAt!).getTime()).toBeGreaterThan(Date.now());

    expect((await agent.post(`/api/todo/items/${once.id}/snooze`)).status).toBe(204);
    res = (await agent.post('/api/todo/sync').send({ cursor: null })).body as TodoSyncResultDto;
    const due = new Date(byId(once.id).dueAt!).getTime() - Date.now();
    expect(due).toBeGreaterThan(8 * 60_000);
    expect(due).toBeLessThanOrEqual(10 * 60_000);

    // Someone else's task: not found.
    const other = await signedIn('member');
    expect((await other.agent.post(`/api/todo/items/${once.id}/done`)).status).toBe(404);
  });

  it('works out the next time in Dhaka time, skipping Fridays', () => {
    // Thu 10 Dec 2026, 10:00 in Dhaka → Sat 12 Dec, 10:00.
    const thu = new Date('2026-12-10T04:00:00Z');
    expect(nextOccurrence(thu, 'weekdays', new Date('2026-12-10T05:00:00Z')).toISOString()).toBe(
      '2026-12-12T04:00:00.000Z',
    );
    // 31 Jan → 28 Feb.
    expect(
      nextOccurrence(
        new Date('2026-01-31T03:00:00Z'),
        'monthly',
        new Date('2026-01-31T04:00:00Z'),
      ).toISOString(),
    ).toBe('2026-02-28T03:00:00.000Z');
    // 11 PM in Dhaka is already the next day in Dhaka: a weekly task stays on that weekday.
    expect(
      nextOccurrence(
        new Date('2026-12-10T17:00:00Z'),
        'weekly',
        new Date('2026-12-10T18:00:00Z'),
      ).toISOString(),
    ).toBe('2026-12-17T17:00:00.000Z');
  });
});
