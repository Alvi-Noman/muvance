import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TodoSyncResultDto } from '@muvance/shared';
import { collections } from '@/db/client';
import { todoPushTransport, todoService } from '@/modules/todo/todo.service';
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
