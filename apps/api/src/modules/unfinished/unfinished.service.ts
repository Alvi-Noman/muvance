import { ObjectId } from 'mongodb';
import {
  hasOwnWebsite,
  isPhone,
  NOT_ELIGIBLE_MESSAGE,
  salesVerdict,
  type CreateBookingInput,
  type UnfinishedBookingData,
  type UnfinishedBookingDto,
} from '@muvance/shared';
import { collections } from '@/db/client';
import type { UnfinishedBookingDoc, UserDoc } from '@/db/types';
import { logActivity, newLead, phoneKey } from '@/modules/leads/leads.helpers';
import { recordingsService } from '@/modules/recordings/recordings.service';
import { HttpError } from '@/utils/http-error';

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

  async list(): Promise<{ items: UnfinishedBookingDto[]; total: number }> {
    const docs = await collections
      .unfinishedBookings()
      .find({ status: 'open' })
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
      };
    });
    return { items, total: items.length };
  },

  /** Turns it into a lead (or uses the lead that already has this phone number). */
  async addToLeads(id: string, actor: UserDoc) {
    const doc: UnfinishedBookingDoc = await findOpen(id);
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
        tags: ['unfinished booking'],
      });
      await collections.leads().insertOne(lead);
      await logActivity(
        lead._id,
        'created',
        `Started booking a call on the website but didn't finish. Added by ${actor.name}`,
        actor._id,
      );
    }
    await collections
      .unfinishedBookings()
      .updateOne(
        { _id: doc._id },
        { $set: { status: 'added', leadId: lead._id, updatedAt: new Date() } },
      );
    await recordingsService.linkToLead(lead._id, doc.visitorId ?? undefined);
    return { leadId: lead._id.toHexString() };
  },

  async remove(id: string) {
    const { deletedCount } = await collections
      .unfinishedBookings()
      .deleteOne({ _id: id, status: 'open' });
    if (!deletedCount) throw HttpError.notFound('That unfinished booking is no longer on the list');
  },
};
