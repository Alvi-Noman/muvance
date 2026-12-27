import { ObjectId, type Filter } from 'mongodb';
import {
  callOutcomeLabels,
  hasOwnWebsite,
  isPhone,
  NOT_ELIGIBLE_MESSAGE,
  salesVerdict,
  type CreateBookingInput,
  type UnfinishedBookingData,
  type UnfinishedBookingDto,
  type UnfinishedListQuery,
  type LogUnfinishedCallData,
  type GrowthMeetingData,
  type GrowthStageInput,
  type OfferChoiceData,
} from '@muvance/shared';
import { collections } from '@/db/client';
import type { UnfinishedBookingDoc, UserDoc } from '@/db/types';
import { logActivity, newLead, phoneKey } from '@/modules/leads/leads.helpers';
import { leadsService } from '@/modules/leads/leads.service';
import { recordingsService } from '@/modules/recordings/recordings.service';
import { HttpError } from '@/utils/http-error';

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether they have no site of their own. An empty website only counts once they've gone past
 * it (filled in a later field or pressed Book); before that we simply don't know.
 */
function lacksWebsite(d: UnfinishedBookingDoc) {
  if (d.website) return !hasOwnWebsite(d.website);
  return !!(d.attempted || d.monthlySales || d.message);
}

/** Their first low answer, judged by today's minimum in case it has changed since. */
const isLowSales = (d: UnfinishedBookingDoc) => !!d.lowSales && salesVerdict(d.lowSales) === 'low';

/** Their visits that can still be replayed: by visit id, and the latest one per visitor. */
async function findReplays(docs: UnfinishedBookingDoc[]) {
  const ids = docs.flatMap((d) => (d.recordingId ? [d.recordingId] : []));
  const visitors = docs.flatMap((d) => (d.visitorId ? [d.visitorId] : []));
  const recs = await collections
    .recordings()
    .find(
      {
        chunkCount: { $gt: 0 },
        $or: [{ _id: { $in: ids } }, { visitorId: { $in: visitors } }],
      },
      { projection: { visitorId: 1 } },
    )
    .sort({ startedAt: 1 })
    .toArray();
  return {
    ids: new Set(recs.map((r) => r._id)),
    byVisitor: new Map(recs.map((r) => [r.visitorId, r._id])),
  };
}

/**
 * Their lead: the one with this phone number, or a new one. Calls made before they were a lead
 * go on its timeline, at the time they happened (once: later calls are logged on the lead).
 */
async function leadFor(
  doc: UnfinishedBookingDoc,
  actor: UserDoc,
  tags: string[],
  why: string,
  growth = false,
) {
  if (!doc.phoneKey) throw HttpError.badRequest("They didn't leave a full phone number");
  let lead = await collections.leads().findOne({ phoneKey: doc.phoneKey });
  if (!lead) {
    lead = newLead({
      name: doc.name || 'Unknown (unfinished booking)',
      phone: doc.phone,
      source: 'website',
      businessName: doc.businessName,
      website: doc.website,
      monthlySales: doc.monthlySales,
      message: doc.message,
      tags,
      // Growth Starter leads stay out of the website pipeline, with whoever handles them.
      ...(growth && { stage: 'growth_starter' as const, assigneeId: actor._id }),
    });
    await collections.leads().insertOne(lead);
    await logActivity(lead._id, 'created', `${why}. Added by ${actor.name}`, actor._id);
  }
  const calls = doc.leadId ? [] : (doc.calls ?? []);
  if (calls.length) {
    await collections.activities().insertMany(
      calls.map((c) => ({
        _id: new ObjectId(),
        leadId: lead._id,
        type: 'call' as const,
        body: `${callOutcomeLabels[c.outcome]} (before they were a lead)${c.note ? `: ${c.note}` : ''}`,
        meta: { outcome: c.outcome },
        actorId: c.byId,
        createdAt: c.at,
      })),
    );
  }
  await recordingsService.linkToLead(lead._id, doc.visitorId ?? undefined);
  return lead;
}

const GROWTH_TAG = 'Growth Starter';
const GROWTH_WHY = 'Under 4 lac: saw the Growth Starter offer on the website';

async function findOpen(id: string) {
  const doc = await collections.unfinishedBookings().findOne({ _id: id, status: 'open' });
  if (!doc) throw HttpError.notFound('That unfinished booking is no longer on the list');
  return doc;
}

export const unfinishedService = {
  /** Saves (or updates) what someone has typed so far. Ignored once they've booked. */
  async save(input: UnfinishedBookingData) {
    const now = new Date();
    // A save that arrives just after they booked (or from someone with a call already
    // booked) isn't unfinished.
    const key = isPhone(input.phone) ? phoneKey(input.phone) : '';
    const booked =
      key && (await collections.leads().findOne({ phoneKey: key, nextMeetingAt: { $gt: now } }));
    if (booked) return;
    // Only answers they pressed Book with count: that's when the form tells them about the
    // minimum. Before that they may still be typing or fixing a mistake.
    const lowSales = input.history.find(
      (h) => h.field === 'monthlySales' && h.pressed && salesVerdict(h.value) === 'low',
    )?.value;
    const fields = {
      phoneKey: key,
      name: input.name,
      phone: input.phone,
      businessName: input.businessName,
      website: input.website,
      monthlySales: input.monthlySales,
      message: input.message,
      history: input.history,
      attempted: input.attempted,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      timeZone: input.timeZone ?? null,
      // Early saves can come before the visit is registered: never wipe what's known.
      ...(input.visitorId && { visitorId: input.visitorId }),
      ...(input.recordingId && { recordingId: input.recordingId }),
      ...(lowSales && { lowSales }),
      updatedAt: now,
    };
    const initial = {
      status: 'open' as const,
      leadId: null,
      createdAt: now,
      ...(!input.visitorId && { visitorId: null }),
      ...(!input.recordingId && { recordingId: null }),
      ...(!lowSales && { lowSales: null }),
    };
    // Typing a new number into the same form replaces the earlier one.
    await collections
      .unfinishedBookings()
      .updateOne(
        { _id: input.id, status: 'open' },
        { $set: fields, $setOnInsert: initial },
        { upsert: true },
      )
      .catch((error: unknown) => {
        // Already booked or added (status changed): nothing more to save.
        if ((error as { code?: number }).code !== 11000) throw error;
      });
    // The first time the form showed them the Growth Starter offer.
    if (input.offerShown) {
      await collections
        .unfinishedBookings()
        .updateOne(
          { _id: input.id, status: 'open', offer: { $exists: false } },
          { $set: { offer: { shownAt: now, choice: null, choiceAt: null } } },
        );
    }
  },

  /**
   * They pressed a button on the Growth Starter offer. Returns true the first time they say
   * they're interested, which is when the team is alerted and Meta gets a Lead.
   */
  async chooseOffer({ draft, choice }: OfferChoiceData): Promise<boolean> {
    await this.save({ ...draft, offerShown: true });
    const now = new Date();
    const before = await collections
      .unfinishedBookings()
      .findOneAndUpdate(
        { _id: draft.id, status: 'open' },
        { $set: { 'offer.choice': choice, 'offer.choiceAt': now, updatedAt: now } },
      );
    return choice === 'interested' && !!before && before.offer?.choice !== 'interested';
  },

  /**
   * Refuses a booking from someone who already told us their sales are under the minimum and
   * then changed the answer, even after reloading the page. Removing them from the list (or
   * adding them to the leads) lets them book again.
   */
  async assertEligible(input: CreateBookingInput) {
    const candidates = await collections
      .unfinishedBookings()
      .find({
        status: 'open',
        lowSales: { $type: 'string' },
        $or: [
          { phoneKey: phoneKey(input.phone) },
          ...(input.visitorId ? [{ visitorId: input.visitorId }] : []),
        ],
      })
      .sort({ updatedAt: -1 })
      .toArray();
    const flagged = candidates.find(isLowSales);
    if (!flagged) return;
    // Keep what they ended up writing next to what they wrote first.
    const now = new Date();
    const entry = {
      field: 'monthlySales' as const,
      value: input.monthlySales,
      at: now.toISOString(),
      done: true,
    };
    await collections.unfinishedBookings().updateOne(
      { _id: flagged._id },
      {
        $set: { monthlySales: input.monthlySales, attempted: true, updatedAt: now },
        $push: { history: { $each: [entry], $slice: -60 } },
      },
    );
    throw new HttpError(422, NOT_ELIGIBLE_MESSAGE);
  },

  /** After a real booking: that person is no longer unfinished. */
  async markBooked(leadId: ObjectId, phone: string, visitorId?: string) {
    await collections.unfinishedBookings().updateMany(
      {
        status: 'open',
        $or: [{ phoneKey: phoneKey(phone) }, ...(visitorId ? [{ visitorId }] : [])],
      },
      { $set: { status: 'booked', leadId, updatedAt: new Date() } },
    );
  },

  async list(query: UnfinishedListQuery = {}): Promise<{
    items: UnfinishedBookingDto[];
    total: number;
  }> {
    const filter: Filter<UnfinishedBookingDoc> = { status: 'open' };
    // When they started filling in the form.
    if (query.from || query.to) {
      filter.createdAt = {
        ...(query.from && { $gte: new Date(query.from) }),
        ...(query.to && { $lt: new Date(query.to) }),
      };
    }
    if (query.called === 'yes') filter['calls.0'] = { $exists: true };
    else if (query.called === 'no') filter['calls.0'] = { $exists: false };
    if (query.q) {
      const rx = new RegExp(escapeRegex(query.q), 'i');
      const digits = query.q.replace(/\D/g, '');
      filter.$or = [
        { name: rx },
        { phone: rx },
        { businessName: rx },
        { website: rx },
        { monthlySales: rx },
        { message: rx },
        ...(digits.length >= 4 ? [{ phoneKey: new RegExp(escapeRegex(digits)) }] : []),
      ];
    }
    const docs = await collections
      .unfinishedBookings()
      .find(filter)
      .sort({ updatedAt: -1 })
      .limit(500)
      .toArray();
    const leads = await collections
      .leads()
      .find(
        { phoneKey: { $in: [...new Set(docs.map((d) => d.phoneKey).filter(Boolean))] } },
        { projection: { name: 1, phoneKey: 1 } },
      )
      .toArray();
    const byPhone = new Map(leads.map((l) => [l.phoneKey, l]));
    const replays = await findReplays(docs);
    // Ready to pay, and a payment from them confirmed since: paid.
    const waiting = docs.filter((d) => d.growth?.stage === 'payment' && d.leadId);
    const paid = waiting.length
      ? await collections
          .payments()
          .find(
            {
              leadId: { $in: waiting.map((d) => d.leadId!) },
              direction: 'in',
              status: 'paid',
            },
            { projection: { leadId: 1, createdAt: 1 } },
          )
          .toArray()
      : [];
    const paidSince = (d: UnfinishedBookingDoc) =>
      paid.some((p) => p.leadId?.equals(d.leadId!) && p.createdAt >= d.growth!.at);
    const items = docs.map((d) => {
      const lead = byPhone.get(d.phoneKey);
      return {
        id: d._id,
        name: d.name,
        phone: d.phone,
        businessName: d.businessName,
        website: d.website,
        monthlySales: d.monthlySales,
        message: d.message,
        history: d.history ?? [],
        attempted: d.attempted ?? false,
        lowSales: isLowSales(d) || salesVerdict(d.monthlySales) === 'low',
        noWebsite: lacksWebsite(d),
        startsAt: d.startsAt?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
        recordingId:
          d.recordingId && replays.ids.has(d.recordingId)
            ? d.recordingId
            : (replays.byVisitor.get(d.visitorId ?? '') ?? null),
        existingLead: lead ? { id: lead._id.toHexString(), name: lead.name } : null,
        calls: (d.calls ?? []).map((c) => ({
          outcome: c.outcome,
          note: c.note,
          by: c.by,
          at: c.at.toISOString(),
        })),
        offer: d.offer
          ? {
              shownAt: d.offer.shownAt.toISOString(),
              choice: d.offer.choice,
              choiceAt: d.offer.choiceAt?.toISOString() ?? null,
            }
          : null,
        leadId: d.leadId?.toHexString() ?? null,
        growth: d.growth
          ? {
              stage:
                d.growth.stage === 'payment' && paidSince(d) ? ('paid' as const) : d.growth.stage,
              at: d.growth.at.toISOString(),
              by: d.growth.by,
              meetingAt: d.growth.meetingAt?.toISOString() ?? null,
            }
          : null,
      };
    });
    return { items, total: items.length };
  },

  /** Turns it into a lead (or uses the lead that already has this phone number). */
  async addToLeads(id: string, actor: UserDoc) {
    const doc: UnfinishedBookingDoc = await findOpen(id);
    const lead = await leadFor(
      doc,
      actor,
      doc.offer ? ['unfinished booking', GROWTH_TAG] : ['unfinished booking'],
      doc.offer ? GROWTH_WHY : "Started booking a call on the website but didn't finish",
    );
    await collections
      .unfinishedBookings()
      .updateOne(
        { _id: doc._id },
        { $set: { status: 'added', leadId: lead._id, updatedAt: new Date() } },
      );
    return { leadId: lead._id.toHexString() };
  },

  /**
   * Under 4 lac: a meeting with them after the first call. It goes in the CRM like any other, so
   * they become a lead (tagged Growth Starter) and stay on Under 4 lac as "Meeting scheduled".
   */
  async scheduleGrowthMeeting(id: string, input: GrowthMeetingData, actor: UserDoc) {
    const doc = await findOpen(id);
    const lead = await leadFor(doc, actor, [GROWTH_TAG], GROWTH_WHY, true);
    const meeting = await leadsService.scheduleMeeting(
      lead._id.toHexString(),
      {
        type: 'growth',
        startsAt: input.startsAt,
        durationMinutes: input.durationMinutes,
        notes: input.notes,
      },
      actor,
    );
    const now = new Date();
    await collections.unfinishedBookings().updateOne(
      { _id: doc._id },
      {
        $set: {
          leadId: lead._id,
          growth: {
            stage: 'meeting',
            at: now,
            by: actor.name,
            meetingId: new ObjectId(meeting.id),
            meetingAt: new Date(meeting.startsAt),
          },
          updatedAt: now,
        },
      },
    );
    return { leadId: lead._id.toHexString() };
  },

  /**
   * Under 4 lac: ready to pay (they become a lead, so the payment link and the payment go on it),
   * not interested, or back to "to call".
   */
  async setGrowthStage(id: string, { stage }: GrowthStageInput, actor: UserDoc) {
    const doc = await findOpen(id);
    const now = new Date();
    let leadId = doc.leadId;
    if (stage === 'payment') {
      leadId = (await leadFor(doc, actor, [GROWTH_TAG], GROWTH_WHY, true))._id;
      await logActivity(leadId, 'note', 'Growth Starter: ready to pay', actor._id);
    }
    await collections.unfinishedBookings().updateOne(
      { _id: doc._id },
      {
        $set: {
          leadId,
          growth: stage
            ? {
                stage,
                at: now,
                by: actor.name,
                // A meeting booked earlier stays on record.
                meetingId: doc.growth?.meetingId ?? null,
                meetingAt: doc.growth?.meetingAt ?? null,
              }
            : null,
          updatedAt: now,
        },
      },
    );
    return { leadId: leadId?.toHexString() ?? null };
  },

  /** Notes a call to them: what happened, who called, when. */
  async logCall(id: string, input: LogUnfinishedCallData, actor: UserDoc) {
    const doc = await findOpen(id);
    // Already a lead (Under 4 lac): the call goes on its timeline too.
    if (doc.leadId) {
      await leadsService.addActivity(
        doc.leadId.toHexString(),
        { type: 'call', outcome: input.outcome, body: input.note },
        actor,
      );
    }
    await collections.unfinishedBookings().updateOne(
      { _id: id, status: 'open' },
      {
        $push: {
          calls: {
            outcome: input.outcome,
            note: input.note,
            byId: actor._id,
            by: actor.name,
            at: new Date(),
          },
        },
      },
    );
  },

  async remove(id: string) {
    const { deletedCount } = await collections
      .unfinishedBookings()
      .deleteOne({ _id: id, status: 'open' });
    if (!deletedCount) throw HttpError.notFound('That unfinished booking is no longer on the list');
  },
};
