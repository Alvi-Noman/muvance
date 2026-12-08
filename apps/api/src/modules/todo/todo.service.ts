import { ObjectId } from 'mongodb';
import webpush from 'web-push';
import {
  callOutcomeLabels,
  can,
  type CallOutcome,
  followUpChannelLabels,
  meetingTypeLabels,
  type TodoActivityDto,
  type TodoActivityEntryDto,
  type TodoActivityQuery,
  type TodoCrmDto,
  type TodoRoleInput,
  type TodoBoardDto,
  type TodoItemDto,
  type TodoPersonDto,
  type TodoPushSubscriptionInput,
  type TodoReminderPayload,
  type TodoRepeat,
  type TodoSyncInput,
  type TodoSyncResultDto,
} from '@muvance/shared';
import { env } from '@/config/env';
import { hostTimeZone } from '@/config/booking';
import { collections } from '@/db/client';
import type { ActivityDoc, TodoBoardDoc, TodoItemDoc, UserDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { HttpError } from '@/utils/http-error';
import { appsOf, avatarUrlOf, mailboxOf } from '@/modules/auth/account';
import { vapidKeys } from '@/modules/chat/push';

/**
 * Muvance To-do. Devices keep everything offline and send their changes in batches; the newer
 * change (by the device's clock) wins. Every stored change gets a `rev` (server time, ms), and
 * devices ask for what changed since the last one they saw.
 */

/** Pulls overlap by this much, so a write that was in flight during the last pull isn't missed. */
const OVERLAP_MS = 10_000;
/** A device away longer than this gets everything again (deleted things are purged after 30 days). */
const FULL_AFTER_MS = 25 * 24 * 60 * 60_000;
/** On a full load, finished tasks older than this stay on the server only. */
const DONE_KEPT_MS = 60 * 24 * 60 * 60_000;
/** Reminders older than this are skipped (e.g. after the server was down for a while). */
const REMIND_WITHIN_MS = 12 * 60 * 60_000;

const isManager = (user: UserDoc) => can(user.role, 'team:manage');

/** Everyone sees their own boards; managers see the whole team's. */
const scopeOf = (user: UserDoc): { ownerId?: ObjectId } =>
  isManager(user) ? {} : { ownerId: user._id };

const mayWrite = (user: UserDoc, ownerId: ObjectId) => ownerId.equals(user._id) || isManager(user);

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function boardDto(b: TodoBoardDoc): TodoBoardDto {
  return {
    id: b._id,
    ownerId: b.ownerId.toHexString(),
    name: b.name,
    color: b.color,
    note: b.note,
    position: b.position,
    deleted: b.deleted,
    updatedAt: b.updatedAt.toISOString(),
    rev: b.rev,
  };
}

function itemDto(i: TodoItemDoc): TodoItemDto {
  return {
    id: i._id,
    boardId: i.boardId,
    ownerId: i.ownerId.toHexString(),
    createdBy: i.createdBy.toHexString(),
    title: i.title,
    notes: i.notes,
    done: i.done,
    doneAt: iso(i.doneAt),
    priority: i.priority,
    dueAt: iso(i.dueAt),
    allDay: i.allDay,
    ring: i.ring ?? false,
    repeat: i.repeat,
    doneLog: (i.doneLog ?? []).map((d) => d.toISOString()),
    subtasks: i.subtasks,
    position: i.position,
    deleted: i.deleted,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
    rev: i.rev,
  };
}

/** Active accounts among these ids (a manager can only make boards for real teammates). */
async function activeIds(ids: string[]) {
  const unique = [...new Set(ids)].map((id) => new ObjectId(id));
  if (!unique.length) return new Set<string>();
  const users = await collections
    .users()
    .find({ _id: { $in: unique }, status: 'active' }, { projection: { _id: 1 } })
    .toArray();
  return new Set(users.map((u) => u._id.toHexString()));
}

async function people(user: UserDoc): Promise<TodoPersonDto[]> {
  const users = isManager(user)
    ? await collections.users().find({ status: 'active' }).sort({ name: 1 }).toArray()
    : [user];
  return Promise.all(
    users.map(async (u) => ({
      id: u._id.toHexString(),
      name: u.name,
      avatarUrl: avatarUrlOf(u, await mailboxOf(u).catch(() => null)),
      jobRole: u.jobRole ?? null,
    })),
  );
}

/**
 * The next time a repeating task comes back, after now, in Dhaka time (as the app works it out
 * on the phone; Friday is the weekend). Used when it's ticked off from a notification.
 */
export function nextOccurrence(from: Date, repeat: TodoRepeat, now = new Date()): Date {
  const shift = hostTimeZone.utcOffsetMinutes * 60_000;
  // Dhaka's wall-clock time, read with the UTC getters.
  const local = new Date(from.getTime() + shift);
  const day = local.getUTCDate();
  const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
  let d = local;
  const step = () => {
    switch (repeat) {
      case 'weekdays':
        d = plusDays(d, 1);
        while (d.getUTCDay() === 5) d = plusDays(d, 1);
        break;
      case 'weekly':
        d = plusDays(d, 7);
        break;
      case 'monthly': {
        const y = d.getUTCFullYear();
        const m = d.getUTCMonth() + 1;
        const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        d = new Date(
          Date.UTC(
            y,
            m,
            Math.min(day, last),
            d.getUTCHours(),
            d.getUTCMinutes(),
            d.getUTCSeconds(),
          ),
        );
        break;
      }
      default:
        d = plusDays(d, 1);
    }
  };
  const nowLocal = new Date(now.getTime() + shift);
  step();
  for (let guard = 0; d <= nowLocal && guard < 1000; guard++) step();
  return new Date(d.getTime() - shift);
}

/** Midnight (Dhaka time) at the start of a "2026-12-08" day, `plus` days later. */
function dayStart(day: string, plus = 0) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + plus) - hostTimeZone.utcOffsetMinutes * 60_000);
}

/** A CRM timeline event as a line in someone's day. */
function describeActivity(
  a: ActivityDoc,
): Pick<TodoActivityEntryDto, 'kind' | 'title' | 'detail' | 'outcome'> {
  const body = a.body.trim();
  switch (a.type) {
    case 'call': {
      const outcome = (a.meta.outcome as CallOutcome | undefined) ?? null;
      const label = outcome ? callOutcomeLabels[outcome] : null;
      const at = label ? body.indexOf(label) : -1;
      if (!label || at < 0) return { kind: 'call', title: label ?? 'Call', detail: body, outcome };
      // "Discovery call didn’t happen. Didn’t pick up (attempt 2): notes" → title + notes.
      const rest = body.slice(at + label.length);
      const attempt = /^ \(attempt \d+\)/.exec(rest)?.[0] ?? '';
      return {
        kind: 'call',
        title: `${body.slice(0, at)}${label}${attempt}`,
        detail: rest.slice(attempt.length).replace(/^:\s*/, '').trim(),
        outcome,
      };
    }
    case 'note': {
      // The first line is the headline; the rest is shown under it.
      const [first = '', ...rest] = body.split('\n');
      const long = first.length > 140;
      return {
        kind: 'note',
        title: long ? `${first.slice(0, 140).trimEnd()}…` : first.trim(),
        detail: long ? body : rest.join('\n').trim(),
        outcome: null,
      };
    }
    case 'stage_changed':
      return { kind: 'stage', title: body, detail: '', outcome: null };
    case 'meeting_booked':
    case 'meeting_updated':
      return { kind: 'meeting', title: body, detail: '', outcome: null };
    case 'follow_up':
      return { kind: 'follow_up', title: body, detail: '', outcome: null };
    default:
      return { kind: 'lead', title: body, detail: '', outcome: null };
  }
}

const reminderTime = new Intl.DateTimeFormat('en-US', {
  timeZone: hostTimeZone.name,
  hour: 'numeric',
  minute: '2-digit',
});

/** Sends one push; replaced in tests. Returns false when the subscription is gone for good. */
export const todoPushTransport = {
  async send(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: TodoReminderPayload,
  ): Promise<boolean> {
    const vapid = await vapidKeys();
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: 6 * 60 * 60,
        urgency: 'high',
        topic: payload.itemId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32),
        vapidDetails: {
          subject: `mailto:no-reply@${env.MAIL_DOMAIN}`,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
        },
      });
      return true;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return false;
      logger.warn({ err: error, status }, 'To-do push failed');
      return true;
    }
  },
};

export const todoService = {
  /** Stores the device's changes, then answers with everything it hasn't seen. */
  async sync(input: TodoSyncInput, user: UserDoc): Promise<TodoSyncResultDto> {
    const now = Date.now();
    const stale = {
      boards: new Map<string, TodoBoardDoc>(),
      items: new Map<string, TodoItemDoc>(),
    };
    const owners = await activeIds(input.boards.map((b) => b.ownerId));

    // Boards first: new tasks may be on a board made in the same batch.
    for (const b of input.boards) {
      const ownerId = new ObjectId(b.ownerId);
      const existing = await collections.todoBoards().findOne({ _id: b.id });
      if (existing && !mayWrite(user, existing.ownerId)) continue;
      if (!mayWrite(user, ownerId) || !owners.has(b.ownerId)) {
        if (existing) stale.boards.set(existing._id, existing);
        continue;
      }
      const updatedAt = new Date(b.updatedAt);
      if (existing && existing.updatedAt > updatedAt) {
        stale.boards.set(existing._id, existing);
        continue;
      }
      await collections.todoBoards().updateOne(
        { _id: b.id },
        {
          $set: {
            ownerId,
            name: b.name,
            color: b.color,
            note: b.note,
            position: b.position,
            deleted: b.deleted,
            updatedAt,
            rev: now,
          },
          $setOnInsert: { createdAt: new Date(now) },
        },
        { upsert: true },
      );
    }

    const boardIds = [...new Set(input.items.map((i) => i.boardId))];
    const boards = new Map(
      (
        await collections
          .todoBoards()
          .find({ _id: { $in: boardIds } })
          .toArray()
      ).map((b) => [b._id, b]),
    );
    for (const i of input.items) {
      const existing = await collections.todoItems().findOne({ _id: i.id });
      if (existing && !mayWrite(user, existing.ownerId)) continue;
      const board = boards.get(i.boardId);
      if (!board || !mayWrite(user, board.ownerId)) {
        if (existing) stale.items.set(existing._id, existing);
        continue;
      }
      const updatedAt = new Date(i.updatedAt);
      if (existing && existing.updatedAt > updatedAt) {
        stale.items.set(existing._id, existing);
        continue;
      }
      const dueAt = i.dueAt ? new Date(i.dueAt) : null;
      // A new time means a new reminder.
      const remindedFor =
        existing?.remindedFor && dueAt && existing.remindedFor.getTime() === dueAt.getTime()
          ? existing.remindedFor
          : null;
      await collections.todoItems().updateOne(
        { _id: i.id },
        {
          $set: {
            boardId: i.boardId,
            ownerId: board.ownerId,
            title: i.title,
            notes: i.notes,
            done: i.done,
            doneAt: i.doneAt ? new Date(i.doneAt) : null,
            priority: i.priority,
            dueAt,
            allDay: i.allDay,
            ring: i.ring,
            repeat: i.repeat,
            doneLog: i.doneLog.map((d) => new Date(d)),
            subtasks: i.subtasks,
            position: i.position,
            deleted: i.deleted,
            createdAt: existing?.createdAt ?? new Date(i.createdAt),
            updatedAt,
            rev: now,
            remindedFor,
          },
          $setOnInsert: { createdBy: user._id },
        },
        { upsert: true },
      );
    }

    // Then what the device hasn't seen.
    const full = input.cursor === null || input.cursor < now - FULL_AFTER_MS;
    const scope = scopeOf(user);
    const [boardDocs, itemDocs] = full
      ? await Promise.all([
          collections
            .todoBoards()
            .find({ ...scope, deleted: false })
            .toArray(),
          collections
            .todoItems()
            .find({
              ...scope,
              deleted: false,
              $or: [{ done: false }, { doneAt: { $gte: new Date(now - DONE_KEPT_MS) } }],
            })
            .toArray(),
        ])
      : await Promise.all([
          collections
            .todoBoards()
            .find({ ...scope, rev: { $gt: input.cursor! } })
            .toArray(),
          collections
            .todoItems()
            .find({ ...scope, rev: { $gt: input.cursor! } })
            .toArray(),
        ]);
    for (const b of boardDocs) stale.boards.delete(b._id);
    for (const i of itemDocs) stale.items.delete(i._id);

    return {
      cursor: Math.max(0, now - OVERLAP_MS),
      full,
      boards: [...boardDocs, ...stale.boards.values()].map(boardDto),
      items: [...itemDocs, ...stale.items.values()].map(itemDto),
      people: await people(user),
      canSeeTeam: isManager(user),
      jobRole: user.jobRole ?? null,
    };
  },

  /** Your role (or, for a manager, a teammate's). */
  async setRole(input: TodoRoleInput, user: UserDoc) {
    const target = input.userId ? new ObjectId(input.userId) : user._id;
    if (!target.equals(user._id) && !isManager(user)) throw HttpError.forbidden();
    const res = await collections
      .users()
      .updateOne({ _id: target }, { $set: { jobRole: input.jobRole, updatedAt: new Date() } });
    if (!res.matchedCount) throw HttpError.notFound('Teammate not found');
  },

  /**
   * A BDE's CRM work, read-only: their open follow-ups due by the end of today (late ones too),
   * and today's booked calls for leads they own. The work itself is done in the Admin CRM.
   */
  async crm(user: UserDoc): Promise<TodoCrmDto> {
    const base = {
      adminUrl: env.ADMIN_URL.replace(/\/$/, ''),
      fetchedAt: new Date().toISOString(),
    };
    if (!appsOf(user).admin || !can(user.role, 'leads:read')) {
      return { ...base, available: false, followUps: [], meetings: [] };
    }
    const endOfDay = new Date(Date.now() + 36 * 60 * 60_000);
    const [followUps, leads] = await Promise.all([
      collections
        .followUps()
        .find({ assigneeId: user._id, status: 'open', dueAt: { $lte: endOfDay } })
        .sort({ dueAt: 1 })
        .limit(50)
        .toArray(),
      collections
        .leads()
        .find({ assigneeId: user._id }, { projection: { _id: 1 } })
        .toArray(),
    ]);
    const meetings = await collections
      .meetings()
      .find({
        leadId: { $in: leads.map((l) => l._id) },
        status: 'scheduled',
        startsAt: { $gte: new Date(Date.now() - 2 * 60 * 60_000), $lte: endOfDay },
      })
      .sort({ startsAt: 1 })
      .limit(20)
      .toArray();
    const ids = [...new Set([...followUps, ...meetings].map((x) => x.leadId.toHexString()))];
    const names = new Map(
      (
        await collections
          .leads()
          .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { name: 1 } })
          .toArray()
      ).map((l) => [l._id.toHexString(), l.name]),
    );
    return {
      ...base,
      available: true,
      followUps: followUps.map((f) => ({
        id: f._id.toHexString(),
        leadId: f.leadId.toHexString(),
        leadName: names.get(f.leadId.toHexString()) ?? 'Lead',
        what: followUpChannelLabels[f.channel],
        note: f.note,
        dueAt: f.dueAt.toISOString(),
      })),
      meetings: meetings.map((m) => ({
        id: m._id.toHexString(),
        leadId: m.leadId.toHexString(),
        leadName: names.get(m.leadId.toHexString()) ?? 'Lead',
        what: meetingTypeLabels[m.type],
        startsAt: m.startsAt.toISOString(),
      })),
    };
  },

  /**
   * "Done" or "Snooze 10 min" pressed on a reminder while the app is closed (so the phone's
   * copy can't do it): changed here, and the phones get it on their next sync.
   */
  async remindAction(id: string, action: 'done' | 'snooze', user: UserDoc) {
    const item = await collections.todoItems().findOne({ _id: id, deleted: false });
    if (!item || !mayWrite(user, item.ownerId)) throw HttpError.notFound('Task not found');
    const now = new Date();
    let set: Partial<TodoItemDoc>;
    if (action === 'snooze') {
      const at = new Date(now.getTime() + 10 * 60_000);
      at.setUTCSeconds(0, 0);
      set = { dueAt: at, allDay: false, remindedFor: null };
    } else if (item.done) {
      return;
    } else if (item.repeat !== 'none' && item.dueAt) {
      set = {
        dueAt: nextOccurrence(item.dueAt, item.repeat, now),
        subtasks: item.subtasks.map((s) => ({ ...s, done: false })),
        doneLog: [...(item.doneLog ?? []), now].slice(-100),
        remindedFor: null,
      };
    } else {
      set = { done: true, doneAt: now };
    }
    await collections
      .todoItems()
      .updateOne({ _id: id }, { $set: { ...set, updatedAt: now, rev: now.getTime() } });
  },

  /**
   * What people did, day by day: tasks they ticked off in To-do, and their calls, notes and
   * other work on leads in the Admin CRM. Everyone sees their own; managers see anyone's.
   */
  async activity(query: TodoActivityQuery, user: UserDoc): Promise<TodoActivityDto> {
    const who = query.userId ?? user._id.toHexString();
    if (who !== user._id.toHexString() && !isManager(user)) {
      throw HttpError.forbidden('You can only see your own activity');
    }
    const everyone = await people(user);
    const team = who === 'all' ? everyone : everyone.filter((p) => p.id === who);
    if (!team.length) throw HttpError.notFound('Teammate not found');
    const ids = team.map((p) => new ObjectId(p.id));

    const range = { $gte: dayStart(query.from), $lt: dayStart(query.to, 1) };
    const [items, activities] = await Promise.all([
      collections
        .todoItems()
        .find({
          ownerId: { $in: ids },
          deleted: false,
          $or: [{ done: true, doneAt: range }, { doneLog: { $elemMatch: range } }],
        })
        .limit(5000)
        .toArray(),
      collections
        .activities()
        .find({ actorId: { $in: ids }, createdAt: range })
        .sort({ createdAt: 1 })
        .limit(5000)
        .toArray(),
    ]);

    const boardIds = [...new Set(items.map((i) => i.boardId))];
    const boards = new Map(
      (
        await collections
          .todoBoards()
          .find({ _id: { $in: boardIds } }, { projection: { name: 1 } })
          .toArray()
      ).map((b) => [b._id, b.name]),
    );
    const leadIds = [...new Set(activities.map((a) => a.leadId.toHexString()))];
    const leads = new Map(
      (
        await collections
          .leads()
          .find(
            { _id: { $in: leadIds.map((id) => new ObjectId(id)) } },
            { projection: { name: 1, businessName: 1 } },
          )
          .toArray()
      ).map((l) => [
        l._id.toHexString(),
        l.businessName ? `${l.name} · ${l.businessName}` : l.name,
      ]),
    );

    const entries: TodoActivityEntryDto[] = [];
    const inRange = (d: Date) => d >= range.$gte && d < range.$lt;
    for (const i of items) {
      const times = [...(i.doneLog ?? [])];
      if (i.done && i.doneAt) times.push(i.doneAt);
      const client = i.boardId.startsWith('personal-') ? null : (boards.get(i.boardId) ?? null);
      for (const at of times.filter(inRange)) {
        entries.push({
          id: `${i._id}@${at.getTime()}`,
          personId: i.ownerId.toHexString(),
          at: at.toISOString(),
          kind: 'task',
          title: i.title,
          detail: i.notes.trim(),
          client,
          leadId: null,
          outcome: null,
        });
      }
    }
    for (const a of activities) {
      entries.push({
        id: a._id.toHexString(),
        personId: a.actorId!.toHexString(),
        at: a.createdAt.toISOString(),
        ...describeActivity(a),
        client: leads.get(a.leadId.toHexString()) ?? 'Lead',
        leadId: a.leadId.toHexString(),
      });
    }
    entries.sort((a, b) => a.at.localeCompare(b.at));
    return {
      from: query.from,
      to: query.to,
      people: team,
      entries,
      adminUrl: env.ADMIN_URL.replace(/\/$/, ''),
    };
  },

  async publicKey() {
    try {
      return (await vapidKeys()).publicKey;
    } catch {
      return null;
    }
  },

  async subscribe(userId: ObjectId, sub: TodoPushSubscriptionInput) {
    const now = new Date();
    // One device belongs to whoever signed in on it last.
    await collections.todoPushSubscriptions().updateOne(
      { endpoint: sub.endpoint },
      {
        $set: { userId, keys: sub.keys, updatedAt: now },
        $setOnInsert: { _id: new ObjectId(), createdAt: now },
      },
      { upsert: true },
    );
  },

  async unsubscribe(userId: ObjectId, endpoint: string) {
    await collections.todoPushSubscriptions().deleteOne({ endpoint, userId });
  },

  /**
   * Phone and desktop alerts for tasks whose time just came, for when the app is closed (an open
   * app alerts by itself, offline too). Each time is sent once. Never throws.
   */
  async sendDueReminders() {
    try {
      const now = Date.now();
      const due = await collections
        .todoItems()
        .find({
          done: false,
          deleted: false,
          allDay: false,
          dueAt: { $lte: new Date(now), $gte: new Date(now - REMIND_WITHIN_MS) },
          $expr: { $ne: ['$remindedFor', '$dueAt'] },
        })
        .limit(200)
        .toArray();
      for (const item of due) {
        const claimed = await collections
          .todoItems()
          .updateOne(
            { _id: item._id, dueAt: item.dueAt, remindedFor: item.remindedFor },
            { $set: { remindedFor: item.dueAt } },
          );
        if (!claimed.modifiedCount) continue;
        const board = await collections.todoBoards().findOne({ _id: item.boardId });
        if (!board || board.deleted) continue;
        const subs = await collections
          .todoPushSubscriptions()
          .find({ userId: item.ownerId })
          .toArray();
        if (!subs.length) continue;
        const payload: TodoReminderPayload = {
          kind: 'todo-reminder',
          title: item.title,
          body: `${board.name} · ${reminderTime.format(item.dueAt!)}`,
          itemId: item._id,
          boardId: item.boardId,
          dueAt: item.dueAt!.toISOString(),
          tag: `todo:${item._id}`,
          ring: item.ring ?? false,
        };
        const results = await Promise.all(subs.map((s) => todoPushTransport.send(s, payload)));
        const gone = subs.filter((_, i) => !results[i]).map((s) => s._id);
        if (gone.length) {
          await collections.todoPushSubscriptions().deleteMany({ _id: { $in: gone } });
        }
      }
    } catch (error) {
      logger.error({ err: error }, 'Could not send to-do reminders');
    }
  },

  /** Daily: forget deleted boards and tasks once every device has had a chance to see it. */
  async purgeDeleted() {
    const before = Date.now() - 30 * 24 * 60 * 60_000;
    const boards = await collections
      .todoBoards()
      .find({ deleted: true, rev: { $lt: before } }, { projection: { _id: 1 } })
      .toArray();
    await collections.todoItems().deleteMany({
      $or: [
        { deleted: true, rev: { $lt: before } },
        { boardId: { $in: boards.map((b) => b._id) } },
      ],
    });
    await collections.todoBoards().deleteMany({ _id: { $in: boards.map((b) => b._id) } });
  },
};
