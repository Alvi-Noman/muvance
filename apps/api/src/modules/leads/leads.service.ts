import { ObjectId, type Filter, type Sort } from 'mongodb';
import {
  GUIDELINE_PRICE,
  callOutcomeLabels,
  openStages,
  unansweredOutcomes,
  guidelinePaymentStatusLabels,
  leadStageLabels,
  leadTrackLabels,
  lostReasonLabels,
  calendarOf,
  meetingTypeLabels,
  paymentMethodLabels,
  type GuidelinePaymentInput,
  salesChannelLabels,
  type BulkUpdateLeadsInput,
  type CheckoutsDto,
  type CreateActivityInput,
  type LeadDetailDto,
  type LeadListDto,
  type LeadStage,
  calculateRoas,
  partnerStatusLabels,
  type ProductDto,
  type UpdateLeadInput,
  createLeadSchema,
  leadListQuerySchema,
  scheduleMeetingSchema,
} from '@muvance/shared';
import type { z } from 'zod';
import { hostTimeZone } from '@/config/booking';
import { collections, isDuplicateKeyError } from '@/db/client';
import type { LeadDoc, MeetingDoc, UserDoc } from '@/db/types';
import { toObjectId } from '@/lib/object-id';
import { HttpError } from '@/utils/http-error';
import { followUpsService } from '@/modules/followups/followups.service';
import {
  changeStage,
  logActivity,
  newLead,
  notWebsiteLead,
  overlapsScheduledMeeting,
  phoneKey,
  refreshNextMeeting,
  toActivityDto,
  toActivityDtos,
  toLeadDto,
  toLeadDtos,
  toMeetingDto,
  toMeetingDtos,
  userRefs,
} from './leads.helpers';

type ListQuery = z.output<typeof leadListQuerySchema>;

/** A checkout left this long without paying counts as abandoned. */
const ABANDONED_AFTER_MINUTES = 30;
type CreateInput = z.output<typeof createLeadSchema>;
type ScheduleInput = z.output<typeof scheduleMeetingSchema>;

const sorts: Record<ListQuery['sort'], Sort> = {
  '-createdAt': { createdAt: -1 },
  createdAt: { createdAt: 1 },
  '-lastActivityAt': { lastActivityAt: -1 },
  name: { name: 1 },
  '-revenue': { 'discovery.monthlyRevenue': -1, createdAt: -1 },
  '-decidedAt': { decidedAt: -1, createdAt: -1 },
};

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildFilter(query: Omit<ListQuery, 'page' | 'pageSize' | 'sort'>, actor: UserDoc) {
  const filter: Filter<LeadDoc> = {};
  if (query.stage) filter.stage = query.stage;
  else if (query.nextStep === 'none') filter.stage = { $in: [...openStages] };
  else if (query.excludeLost && !query.nextStep) filter.stage = { $nin: ['lost', 'disqualified'] };
  // Every open lead should have a next step: a meeting or a follow-up.
  if (query.nextStep === 'none') {
    filter.nextMeetingAt = null;
    filter.nextFollowUpAt = null;
  } else if (query.nextStep === 'due') {
    filter.nextFollowUpAt = { $lte: new Date() };
  }
  if (query.list === 'webfolio') filter.webfolio = { $exists: true };
  // 10k Website leads have their own page. Searching, reminders and their own stage still find them.
  else if (!query.q && query.nextStep !== 'due' && query.stage !== 'website_lead') {
    Object.assign(filter, notWebsiteLead);
  }
  if (query.track) filter.track = query.track;
  if (query.tag) filter.tags = query.tag;
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from && { $gte: new Date(query.from) }),
      ...(query.to && { $lt: new Date(query.to) }),
    };
  }
  if (query.assignee === 'me') filter.assigneeId = actor._id;
  else if (query.assignee === 'unassigned') filter.assigneeId = null;
  else if (query.assignee && ObjectId.isValid(query.assignee)) {
    filter.assigneeId = new ObjectId(query.assignee);
  }
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), 'i');
    const digits = query.q.replace(/\D/g, '');
    filter.$or = [
      { name: rx },
      { businessName: rx },
      { phone: rx },
      { website: rx },
      { 'discovery.businessType': rx },
      { 'discovery.products.name': rx },
      ...(digits.length >= 4 ? [{ phoneKey: new RegExp(escapeRegex(digits)) }] : []),
    ];
  }
  return filter;
}

/** Checks that an assignee id points at an active teammate who can work leads. */
async function resolveAssignee(id: string | null | undefined) {
  if (id === undefined) return undefined;
  if (id === null) return null;
  const user = await collections.users().findOne({ _id: toObjectId(id, 'Teammate') });
  if (!user || user.status !== 'active' || user.role === 'viewer' || user.role === 'accountant') {
    throw HttpError.badRequest('Leads can only be assigned to active teammates.');
  }
  return user;
}

async function findLead(id: string) {
  const lead = await collections.leads().findOne({ _id: toObjectId(id, 'Lead') });
  if (!lead) throw HttpError.notFound('Lead not found');
  return lead;
}

const CONTACT_LABELS = {
  name: 'name',
  phone: 'phone',
  businessName: 'business name',
  website: 'website',
  monthlySales: 'monthly sales',
  message: 'booking note',
  tags: 'tags',
} as const;

const formatHostTime = new Intl.DateTimeFormat('en-US', {
  timeZone: hostTimeZone.name,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const roasCell = (adSpend: number | null, delivered: number | null) => {
  const roas = calculateRoas(adSpend, delivered);
  return roas == null ? '' : Number(roas.toFixed(2));
};

/** "Kurti (buy 500, sell 1200)" for the CSV export. */
function describeProduct(p: ProductDto) {
  const prices = [
    p.purchasePrice != null && `buy ${p.purchasePrice}`,
    p.sellingPrice != null && `sell ${p.sellingPrice}`,
  ].filter(Boolean);
  return `${p.name || 'Product'}${prices.length ? ` (${prices.join(', ')})` : ''}`;
}

export const leadsService = {
  async list(query: ListQuery, actor: UserDoc): Promise<LeadListDto> {
    const filter = buildFilter(query, actor);
    const [docs, total] = await Promise.all([
      collections
        .leads()
        .find(filter)
        .sort(
          // On the 10k Website list, newest means their latest booking there.
          query.list === 'webfolio' && query.sort === '-createdAt'
            ? { 'webfolio.bookedAt': -1 }
            : sorts[query.sort],
        )
        .skip((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .toArray(),
      collections.leads().countDocuments(filter),
    ]);
    return { items: await toLeadDtos(docs), total, page: query.page, pageSize: query.pageSize };
  },

  async detail(id: string): Promise<LeadDetailDto> {
    const lead = await findLead(id);
    const [meetings, activities, followUps] = await Promise.all([
      collections.meetings().find({ leadId: lead._id }).sort({ startsAt: -1 }).toArray(),
      collections
        .activities()
        .find({ leadId: lead._id })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray(),
      followUpsService.forLead(lead._id),
    ]);
    const users = await userRefs([lead.assigneeId, ...activities.map((a) => a.actorId)]);
    return {
      lead: toLeadDto(lead, users),
      meetings: meetings.map((m) => toMeetingDto(m, lead)),
      activities: activities.map((a) => toActivityDto(a, users)),
      followUps,
    };
  },

  /** A lead that didn't come through the website (e.g. a referral). Schedule its discovery call next. */
  async create(input: CreateInput, actor: UserDoc) {
    const assignee = await resolveAssignee(input.assigneeId);
    const lead = newLead({
      name: input.name,
      phone: input.phone,
      source: 'manual',
      businessName: input.businessName ?? '',
      website: input.website ?? '',
      monthlySales: input.monthlySales ?? '',
      message: input.message ?? '',
      tags: [...new Set(input.tags)],
      assigneeId: assignee?._id ?? null,
    });
    await collections.leads().insertOne(lead);
    await logActivity(lead._id, 'created', `Added by ${actor.name}`, actor._id);
    return (await toLeadDtos([lead]))[0]!;
  },

  async update(id: string, input: UpdateLeadInput, actor: UserDoc) {
    let lead = await findLead(id);
    const assignee = await resolveAssignee(input.assigneeId);

    // Plain fields, plus discovery/offer merged field by field (dotted paths).
    const set: Record<string, unknown> = {};
    for (const key of Object.keys(CONTACT_LABELS) as (keyof typeof CONTACT_LABELS)[]) {
      if (input[key] !== undefined)
        set[key] = key === 'tags' ? [...new Set(input.tags)] : input[key];
    }
    if (input.phone !== undefined) set.phoneKey = phoneKey(input.phone);
    for (const [key, value] of Object.entries(input.discovery ?? {}))
      set[`discovery.${key}`] = value;
    for (const [key, value] of Object.entries(input.offer ?? {})) set[`offer.${key}`] = value;
    if (assignee !== undefined) set.assigneeId = assignee?._id ?? null;
    for (const [key, value] of Object.entries(input.trial ?? {})) set[`trial.${key}`] = value;
    if (input.trial?.adAccess !== undefined && input.trial.adAccess !== !!lead.trial?.adAccess) {
      set['trial.adAccessAt'] = input.trial.adAccess ? new Date() : null;
    }
    if (input.track !== undefined && input.track !== (lead.track ?? null)) set.track = input.track;
    if (lead.stage === 'lost' && input.lostNote !== undefined && !input.stage)
      set.lostNote = input.lostNote;

    if (Object.keys(set).length) {
      const updated = await collections
        .leads()
        .findOneAndUpdate(
          { _id: lead._id },
          { $set: { ...set, updatedAt: new Date() } },
          { returnDocument: 'after' },
        );
      if (!updated) throw HttpError.notFound('Lead not found');

      // Timeline entries for what changed.
      const edited: string[] = (Object.keys(CONTACT_LABELS) as (keyof typeof CONTACT_LABELS)[])
        .filter(
          (key) =>
            input[key] !== undefined && JSON.stringify(input[key]) !== JSON.stringify(lead[key]),
        )
        .map((key) => CONTACT_LABELS[key]);
      if (input.discovery && Object.keys(input.discovery).length) edited.push('the discovery form');
      if (input.offer && Object.keys(input.offer).length) edited.push('the offer');
      const trialFields = Object.keys(input.trial ?? {}).filter((k) => k !== 'adAccess');
      if (trialFields.length) edited.push('the test campaign');
      if (edited.length)
        await logActivity(lead._id, 'updated', `Updated ${edited.join(', ')}`, actor._id);
      if (set['trial.adAccessAt'] !== undefined) {
        await logActivity(
          lead._id,
          'updated',
          input.trial!.adAccess
            ? 'Ad account access received'
            : 'Ad account access marked as not received',
          actor._id,
        );
      }
      if (set.track !== undefined) {
        await logActivity(
          lead._id,
          'updated',
          input.track ? `Marked as ${leadTrackLabels[input.track].toLowerCase()}` : 'Track cleared',
          actor._id,
        );
      }

      if (assignee !== undefined && !lead.assigneeId?.equals(assignee?._id ?? null)) {
        await logActivity(
          lead._id,
          'assigned',
          assignee ? `Assigned to ${assignee.name}` : 'Unassigned',
          actor._id,
          { to: assignee?._id.toHexString() ?? null },
        );
      }
      lead = updated;
    }

    if (input.stage) {
      lead = await changeStage(lead, input.stage, actor._id, {
        lostReason: input.lostReason,
        lostNote: input.lostNote,
        note: input.disqualifyNote,
      });
    }
    return (await toLeadDtos([lead]))[0]!;
  },

  async bulkUpdate(input: BulkUpdateLeadsInput, actor: UserDoc) {
    if (input.stage === 'lost' && !input.lostReason) {
      throw HttpError.badRequest('Pick a reason for marking these leads as lost.');
    }
    for (const id of input.ids) {
      await this.update(
        id,
        {
          ...(input.stage && { stage: input.stage, lostReason: input.lostReason }),
          ...(input.assigneeId !== undefined && { assigneeId: input.assigneeId }),
        },
        actor,
      );
    }
    return { updated: input.ids.length };
  },

  async remove(id: string) {
    const lead = await findLead(id);
    await Promise.all([
      collections.leads().deleteOne({ _id: lead._id }),
      collections.meetings().deleteMany({ leadId: lead._id }),
      collections.activities().deleteMany({ leadId: lead._id }),
      collections.followUps().deleteMany({ leadId: lead._id }),
    ]);
  },

  /**
   * A note, or a call and what happened. A call keeps count of attempts with no answer, can finish
   * the follow-up it was for, and can set the next one.
   */
  async addActivity(id: string, input: CreateActivityInput, actor: UserDoc) {
    const lead = await findLead(id);
    const body = input.body ?? '';
    // Check the follow-up belongs to this lead before changing anything.
    const followUp = input.followUpId
      ? await collections
          .followUps()
          .findOne({ _id: toObjectId(input.followUpId, 'Follow-up'), leadId: lead._id })
      : null;
    if (input.followUpId && !followUp) throw HttpError.notFound('Follow-up not found');
    // A booked call that didn't happen: check it's this lead's and still on the calendar.
    const meeting = input.meetingId
      ? await collections.meetings().findOne({
          _id: toObjectId(input.meetingId, 'Meeting'),
          leadId: lead._id,
          status: 'scheduled',
        })
      : null;
    if (input.meetingId && !meeting) throw HttpError.notFound('That call is no longer scheduled');

    let activity;
    if (input.type === 'call' && input.outcome) {
      const { outcome } = input;
      const now = new Date();
      const unanswered = unansweredOutcomes.includes(outcome);
      const attempts = unanswered ? (lead.callAttempts ?? 0) + 1 : 0;
      await collections.leads().updateOne(
        { _id: lead._id },
        {
          $set: {
            lastCallOutcome: outcome,
            callAttempts: attempts,
            updatedAt: now,
            ...(outcome === 'connected' || outcome === 'call_back' ? { lastContactedAt: now } : {}),
          },
        },
      );
      if (meeting) {
        // They didn't pick up or didn't show: a no-show. Anything else: the call is called off.
        await collections
          .meetings()
          .updateOne(
            { _id: meeting._id },
            { $set: { status: unanswered ? 'no_show' : 'cancelled', updatedAt: now } },
          );
        await refreshNextMeeting(lead._id);
      }
      const missed = meeting
        ? `${meetingTypeLabels[meeting.type ?? 'discovery']} didn’t happen. `
        : '';
      const text = `${missed}${callOutcomeLabels[outcome]}${unanswered ? ` (attempt ${attempts})` : ''}${body ? `: ${body}` : ''}`;
      activity = await logActivity(lead._id, 'call', text, actor._id, {
        outcome,
        attempts: String(attempts),
        ...(meeting && { meetingId: meeting._id.toHexString() }),
      });
    } else {
      activity = await logActivity(lead._id, input.type, body, actor._id);
    }

    if (followUp && followUp.status === 'open') {
      await followUpsService.update(followUp._id.toHexString(), { status: 'done' }, actor, {
        log: false,
      });
    }
    if (input.followUp) await followUpsService.create(lead._id, input.followUp, actor);
    return (await toActivityDtos([activity]))[0]!;
  },

  /**
   * Schedules a meeting at a time you choose (the proposal meeting, or a discovery call for a
   * lead that didn't book online). Moves the lead forward to match.
   */
  async scheduleMeeting(id: string, input: ScheduleInput, actor: UserDoc) {
    const lead = await findLead(id);
    if (lead.stage === 'won') throw HttpError.badRequest('This lead is already a client.');

    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(startsAt.getTime() + input.durationMinutes * 60_000);
    if (startsAt.getTime() < Date.now() - 5 * 60_000) {
      throw HttpError.badRequest('Pick a time in the future.');
    }
    const calendar = calendarOf(input.type);
    if (await overlapsScheduledMeeting(startsAt, endsAt, undefined, calendar)) {
      throw HttpError.conflict('You already have a meeting at that time.');
    }

    const now = new Date();
    const meeting: MeetingDoc = {
      _id: new ObjectId(),
      leadId: lead._id,
      type: input.type,
      startsAt,
      endsAt,
      status: 'scheduled',
      timeZone: hostTimeZone.name,
      notes: input.notes ?? '',
      fromRequalify: lead.stage === 'disqualified',
      ...(calendar !== 'main' && { calendar }),
      ...(input.type === 'growth' && { hostId: actor._id }),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await collections.meetings().insertOne(meeting);
    } catch (error) {
      if (isDuplicateKeyError(error))
        throw HttpError.conflict('You already have a meeting at that time.');
      throw error;
    }

    await logActivity(
      lead._id,
      'meeting_booked',
      `Scheduled a ${meetingTypeLabels[input.type].toLowerCase()} for ${formatHostTime.format(startsAt)}${meeting.fromRequalify ? ' (from To requalify)' : ''}${meeting.notes ? `. Notes: ${meeting.notes}` : ''}`,
      actor._id,
      { meetingId: meeting._id.toHexString(), startsAt: startsAt.toISOString(), type: input.type },
    );
    await refreshNextMeeting(lead._id);

    // Scheduling a meeting moves the lead to the stage that waits for it.
    const movesFrom: Record<typeof input.type, LeadStage[]> = {
      discovery: ['lost', 'disqualified'],
      proposal: [
        'discovery_booked',
        'discovery_done',
        'ad_access',
        'test_running',
        'team_review',
        'disqualified',
        'lost',
      ],
      intake: ['discovery_booked', 'disqualified', 'guideline_offered', 'lost'],
      presentation: [
        'guideline_offered',
        'intake_booked',
        'guideline_prep',
        'disqualified',
        'lost',
      ],
      growth: ['discovery_booked', 'disqualified', 'lost'],
      webfolio: ['disqualified', 'lost'],
    };
    const stageFor: Record<typeof input.type, LeadStage> = {
      discovery: 'discovery_booked',
      proposal: 'proposal_booked',
      intake: 'intake_booked',
      presentation: 'presentation_booked',
      growth: 'growth_starter',
      webfolio: 'website_lead',
    };
    if (movesFrom[input.type].includes(lead.stage)) {
      const moved = await changeStage(lead, stageFor[input.type], actor._id);
      // A new call after the call back means they turned out to be an established business.
      if (input.type === 'discovery' && lead.stage === 'disqualified') {
        await collections
          .leads()
          .updateOne({ _id: moved._id }, { $set: { track: 'established', requalifiedAt: now } });
      }
    }

    return (await toMeetingDtos([meeting]))[0]!;
  },

  /**
   * Records the Growth Guideline payment: confirms one they sent from the checkout, records one
   * made another way, or agrees they pay after the presentation.
   */
  async setGuidelinePayment(id: string, input: GuidelinePaymentInput, actor: UserDoc) {
    let lead = await findLead(id);
    const now = new Date();
    const current = lead.guideline ?? {};
    const set: Record<string, unknown> = {
      'guideline.payment': input.status,
      'guideline.amount': input.amount ?? current.amount ?? GUIDELINE_PRICE,
      updatedAt: now,
    };
    if (input.method !== undefined) set['guideline.method'] = input.method;
    if (input.reference !== undefined) set['guideline.reference'] = input.reference;
    set['guideline.paidAt'] = input.status === 'paid' ? (current.paidAt ?? now) : null;
    if (!lead.track) set.track = 'early_stage';
    lead =
      (await collections
        .leads()
        .findOneAndUpdate({ _id: lead._id }, { $set: set }, { returnDocument: 'after' })) ?? lead;

    const amount = `৳${(set['guideline.amount'] as number).toLocaleString('en-US')}`;
    const method = lead.guideline?.method
      ? ` by ${paymentMethodLabels[lead.guideline.method]}`
      : '';
    const reference = lead.guideline?.reference ? ` (${lead.guideline.reference})` : '';
    const body =
      input.status === 'paid'
        ? `Guideline payment of ${amount} received${method}${reference}`
        : input.status === 'pay_later'
          ? 'Agreed: they pay for the guideline after the presentation'
          : `Guideline payment set to “${guidelinePaymentStatusLabels[input.status]}”`;
    await logActivity(lead._id, 'updated', body, actor._id);

    // Once paid (or agreed to pay later), a lead still at the payment step can book its intake.
    if (
      (input.status === 'paid' || input.status === 'pay_later') &&
      (lead.stage === 'disqualified' || lead.stage === 'lost')
    ) {
      lead = await changeStage(lead, 'guideline_offered', actor._id);
    }
    return (await toLeadDtos([lead]))[0]!;
  },

  /**
   * The guideline checkout lists: payments people say they sent (to check), checkouts started
   * but not paid (to call back), and people who pay after the presentation.
   */
  async checkouts(): Promise<CheckoutsDto> {
    // Someone still on the payment step isn't "abandoned" yet.
    const settled = new Date(Date.now() - ABANDONED_AFTER_MINUTES * 60_000);
    const find = (filter: Filter<LeadDoc>, sort: Sort) =>
      collections.leads().find(filter).sort(sort).limit(300).toArray().then(toLeadDtos);
    const [toCheck, abandoned, payLater] = await Promise.all([
      find({ 'guideline.payment': 'claimed' }, { updatedAt: -1 }),
      find(
        {
          'guideline.payment': { $in: ['unpaid', null] },
          'guideline.checkoutStartedAt': { $lte: settled },
          stage: { $ne: 'lost' },
        },
        { 'guideline.checkoutStartedAt': -1 },
      ),
      find({ 'guideline.payment': 'pay_later', stage: { $ne: 'lost' } }, { updatedAt: -1 }),
    ]);
    return { toCheck, abandoned, payLater };
  },

  async tags() {
    const tags = await collections.leads().distinct('tags');
    return (tags as string[]).sort((a, b) => a.localeCompare(b));
  },

  async exportCsv(query: ListQuery, actor: UserDoc) {
    const docs = await collections
      .leads()
      .find(buildFilter(query, actor))
      .sort(sorts[query.sort])
      .limit(10_000)
      .toArray();
    const leads = await toLeadDtos(docs);
    const header = [
      'Name',
      'Phone',
      'Business',
      'Website',
      'Stage',
      'Track',
      'Guideline payment',
      'Lost reason',
      'Business type',
      'Products',
      'Monthly revenue',
      'Target revenue',
      'Target months',
      'Who runs ads',
      'Partner',
      'Ad spend (last 30 days)',
      'Delivered sales (last 30 days)',
      'ROAS',
      'Returns out of 10',
      'Why an agency',
      'Product notes',
      'Average order value',
      'Sales channels',
      'Sales target (offer)',
      'Commission %',
      'Source',
      'Next meeting',
      'Created',
      'Booking note',
      'Reference website',
    ];
    const rows = leads.map((l) => [
      l.name,
      l.phone,
      l.businessName,
      l.website,
      leadStageLabels[l.stage],
      l.track ? leadTrackLabels[l.track] : '',
      l.track === 'early_stage' ? guidelinePaymentStatusLabels[l.guideline.payment] : '',
      l.lostReason ? lostReasonLabels[l.lostReason] : '',
      l.discovery.businessType,
      l.discovery.products.map(describeProduct).join('; '),
      l.discovery.monthlyRevenue ?? '',
      l.discovery.targetRevenue ?? '',
      l.discovery.targetMonths ?? '',
      l.discovery.adsRunBy,
      l.discovery.partnerStatus ? partnerStatusLabels[l.discovery.partnerStatus] : '',
      l.discovery.monthlyAdSpend ?? '',
      l.discovery.deliveredSales ?? '',
      roasCell(l.discovery.monthlyAdSpend, l.discovery.deliveredSales),
      l.discovery.returnsPerTen ?? '',
      l.discovery.whyAgency,
      l.discovery.productNotes,
      l.discovery.averageOrderValue ?? '',
      l.discovery.channels.map((c) => salesChannelLabels[c]).join('; '),
      l.offer.salesTarget ?? '',
      l.offer.commissionPercent ?? '',
      l.source,
      l.nextMeetingAt ?? '',
      l.createdAt,
      l.message,
      l.webfolio?.reference ?? '',
    ]);
    return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  },
};

/** Quotes a CSV cell and neutralises spreadsheet formulas (CSV injection). */
function csvCell(value: string | number) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
