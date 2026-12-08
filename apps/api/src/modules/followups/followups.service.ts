import { ObjectId, type Filter } from 'mongodb';
import {
  can,
  followUpChannelLabels,
  type CreateFollowUpInput,
  type FollowUpDto,
  type FollowUpListQuery,
  type UpdateFollowUpInput,
} from '@muvance/shared';
import { hostTimeZone } from '@/config/booking';
import { collections } from '@/db/client';
import type { FollowUpDoc, UserDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { toObjectId } from '@/lib/object-id';
import { pushSender } from '@/modules/devices/devices.service';
import { logActivity, userRefs } from '@/modules/leads/leads.helpers';
import { HttpError } from '@/utils/http-error';
import { refreshNextFollowUp, toFollowUpDto } from './followups.helpers';

/** "Tue, Dec 9, 11:00 AM", in the team's time zone. */
export const formatDue = new Intl.DateTimeFormat('en-US', {
  timeZone: hostTimeZone.name,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** Reminders older than this are skipped (e.g. after the server was down for a while). */
const REMIND_WITHIN_MS = 12 * 60 * 60_000;

async function toDtos(docs: FollowUpDoc[]): Promise<FollowUpDto[]> {
  const leadIds = [...new Set(docs.map((d) => d.leadId.toHexString()))].map(
    (id) => new ObjectId(id),
  );
  const [leads, users] = await Promise.all([
    collections
      .leads()
      .find({ _id: { $in: leadIds } })
      .toArray(),
    userRefs(docs.flatMap((d) => [d.assigneeId, d.createdBy])),
  ]);
  const byId = new Map(leads.map((l) => [l._id.toHexString(), l]));
  return docs.map((d) => toFollowUpDto(d, byId.get(d.leadId.toHexString()), users));
}

/** You, or an active teammate who works leads. */
async function resolveTeammate(id: string | undefined, actor: UserDoc) {
  if (!id || id === actor._id.toHexString()) return actor;
  const user = await collections.users().findOne({ _id: toObjectId(id, 'Teammate') });
  if (!user || user.status !== 'active' || !can(user.role, 'leads:write')) {
    throw HttpError.badRequest('Tasks can only be assigned to active teammates.');
  }
  return user;
}

/** Sends to everyone's phones in the list. Never throws. */
async function pushTo(userIds: ObjectId[], message: Parameters<typeof pushSender.send>[1]) {
  try {
    const devices = await collections
      .devices()
      .find({ userId: { $in: userIds } }, { projection: { token: 1 } })
      .toArray();
    if (!devices.length) return;
    const dead = await pushSender.send(
      devices.map((d) => d.token),
      message,
    );
    if (dead.length) await collections.devices().deleteMany({ token: { $in: dead } });
  } catch (error) {
    logger.error({ err: error }, 'Could not send a push');
  }
}

async function findFollowUp(id: string) {
  const doc = await collections.followUps().findOne({ _id: toObjectId(id, 'Follow-up') });
  if (!doc) throw HttpError.notFound('Follow-up not found');
  return doc;
}

const describe = (f: Pick<FollowUpDoc, 'channel' | 'dueAt' | 'note'>) =>
  `${followUpChannelLabels[f.channel]} on ${formatDue.format(f.dueAt)}${f.note ? ` (“${f.note}”)` : ''}`;

export const followUpsService = {
  /** Open follow-ups (oldest due first, overdue on top), or the ones done in the last 2 weeks. */
  async list(query: FollowUpListQuery, actor: UserDoc) {
    const filter: Filter<FollowUpDoc> = {};
    if (query.mine) filter.assigneeId = actor._id;
    if ((query.status ?? 'open') === 'open') {
      filter.status = 'open';
      const docs = await collections
        .followUps()
        .find(filter)
        .sort({ dueAt: 1 })
        .limit(500)
        .toArray();
      return toDtos(docs);
    }
    filter.status = 'done';
    filter.doneAt = { $gte: new Date(Date.now() - 14 * 24 * 60 * 60_000) };
    const docs = await collections
      .followUps()
      .find(filter)
      .sort({ doneAt: -1 })
      .limit(200)
      .toArray();
    return toDtos(docs);
  },

  /** Open follow-ups for a lead, then the last few done. */
  async forLead(leadId: ObjectId) {
    const [open, done] = await Promise.all([
      collections.followUps().find({ leadId, status: 'open' }).sort({ dueAt: 1 }).toArray(),
      collections
        .followUps()
        .find({ leadId, status: 'done' })
        .sort({ doneAt: -1 })
        .limit(5)
        .toArray(),
    ]);
    return toDtos([...open, ...done]);
  },

  async create(leadId: ObjectId, input: CreateFollowUpInput, actor: UserDoc) {
    const lead = await collections.leads().findOne({ _id: leadId });
    if (!lead) throw HttpError.notFound('Lead not found');
    if (lead.stage === 'won') throw HttpError.badRequest('This lead is already a client.');
    const assignee = await resolveTeammate(input.assigneeId, actor);
    const handedOver = !assignee._id.equals(actor._id);
    const now = new Date();
    const dueAt = new Date(input.dueAt);
    const doc: FollowUpDoc = {
      _id: new ObjectId(),
      leadId,
      channel: input.channel ?? 'call',
      dueAt,
      note: input.note ?? '',
      status: 'open',
      assigneeId: assignee._id,
      createdBy: actor._id,
      // A handover alerts them now; if it's already due, that alert is the reminder.
      remindedAt: handedOver && dueAt <= now ? now : null,
      doneAt: null,
      doneBy: null,
      createdAt: now,
      updatedAt: now,
    };
    await collections.followUps().insertOne(doc);
    await logActivity(
      leadId,
      'follow_up',
      handedOver
        ? `Assigned to ${assignee.name}: ${describe(doc)}`
        : `Follow-up set: ${describe(doc)}`,
      actor._id,
      { followUpId: doc._id.toHexString() },
    );
    if (handedOver) {
      // They take the lead over from here.
      await collections
        .leads()
        .updateOne({ _id: leadId }, { $set: { assigneeId: assignee._id, updatedAt: now } });
      const who = lead.businessName ? `${lead.name} (${lead.businessName})` : lead.name;
      void pushTo([assignee._id], {
        leadId: leadId.toHexString(),
        kind: 'assignment',
        title: `${actor.name} assigned you: ${followUpChannelLabels[doc.channel]}`,
        body: `${who}, by ${formatDue.format(dueAt)}${doc.note ? `. ${doc.note}` : ''}`,
      });
    }
    await refreshNextFollowUp(leadId);
    return (await toDtos([doc]))[0]!;
  },

  /** Mark done or cancelled, or move to another time (which sends a new reminder). */
  async update(id: string, input: UpdateFollowUpInput, actor: UserDoc, opts = { log: true }) {
    const current = await findFollowUp(id);
    const now = new Date();
    const set: Partial<FollowUpDoc> = { updatedAt: now };
    if (input.note !== undefined) set.note = input.note;
    if (input.dueAt) {
      set.dueAt = new Date(input.dueAt);
      set.remindedAt = null;
      // Moving a finished one to a new time opens it again.
      if (!input.status) set.status = 'open';
    }
    if (input.status) {
      set.status = input.status;
      set.doneAt = input.status === 'done' ? now : null;
      set.doneBy = input.status === 'done' ? actor._id : null;
    }
    const updated = await collections
      .followUps()
      .findOneAndUpdate({ _id: current._id }, { $set: set }, { returnDocument: 'after' });
    if (!updated) throw HttpError.notFound('Follow-up not found');

    if (opts.log) {
      const body =
        input.status === 'done'
          ? `Follow-up done: ${describe(updated)}`
          : input.status === 'cancelled'
            ? `Follow-up cancelled: ${describe(current)}`
            : input.dueAt
              ? `Follow-up moved to ${formatDue.format(updated.dueAt)}`
              : null;
      if (body) {
        await logActivity(current.leadId, 'follow_up', body, actor._id, {
          followUpId: current._id.toHexString(),
        });
      }
    }
    await refreshNextFollowUp(current.leadId);
    return (await toDtos([updated]))[0]!;
  },

  /** Open follow-ups due now, for the dashboard. */
  async countDue() {
    return collections.followUps().countDocuments({ status: 'open', dueAt: { $lte: new Date() } });
  },

  /**
   * Phone reminders for follow-ups that just came due: to whoever set it, or to everyone who can
   * see leads if nobody did. Each goes out once. Never throws.
   */
  async sendDueReminders() {
    try {
      const now = new Date();
      const due = await collections
        .followUps()
        .find({
          status: 'open',
          remindedAt: null,
          dueAt: { $lte: now, $gte: new Date(now.getTime() - REMIND_WITHIN_MS) },
        })
        .limit(100)
        .toArray();
      if (!due.length) return;
      await collections
        .followUps()
        .updateMany({ _id: { $in: due.map((d) => d._id) } }, { $set: { remindedAt: now } });

      const leads = await collections
        .leads()
        .find(
          { _id: { $in: due.map((d) => d.leadId) } },
          { projection: { name: 1, businessName: 1 } },
        )
        .toArray();
      const leadById = new Map(leads.map((l) => [l._id.toHexString(), l]));
      const users = await collections
        .users()
        .find({ status: 'active' }, { projection: { role: 1 } })
        .toArray();
      const everyone = users.filter((u) => can(u.role, 'leads:read')).map((u) => u._id);

      for (const f of due) {
        const lead = leadById.get(f.leadId.toHexString());
        if (!lead) continue;
        const who = lead.businessName ? `${lead.name} (${lead.businessName})` : lead.name;
        await pushTo(f.assigneeId ? [f.assigneeId] : everyone, {
          leadId: f.leadId.toHexString(),
          kind: 'follow_up',
          title: `${followUpChannelLabels[f.channel]}: ${who}`,
          body: f.note || 'It’s time to follow up.',
        });
      }
    } catch (error) {
      logger.error({ err: error }, 'Could not send follow-up reminders');
    }
  },
};
