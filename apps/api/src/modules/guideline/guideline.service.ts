import { ObjectId } from 'mongodb';
import {
  GUIDELINE_PRICE,
  paymentMethodLabels,
  type GuidelineCheckoutDto,
  type GuidelineCheckoutInput,
  type GuidelineMeetingInput,
  type GuidelinePayInput,
  type LeadStage,
} from '@muvance/shared';
import { hostTimeZone } from '@/config/booking';
import { collections, isDuplicateKeyError } from '@/db/client';
import type { LeadDoc, MeetingDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { hashToken, randomToken } from '@/lib/security';
import { assertBookable } from '@/modules/bookings/bookings.service';
import {
  changeStage,
  logActivity,
  newLead,
  phoneKey,
  refreshNextMeeting,
} from '@/modules/leads/leads.helpers';
import { HttpError } from '@/utils/http-error';

const taka = (n: number) => `৳${n.toLocaleString('en-US')}`;

/** Stages from which starting the checkout puts the lead on the guideline's payment step. */
const reopenable: LeadStage[] = ['disqualified', 'lost'];

async function leadForToken(token: string) {
  const lead = await collections
    .leads()
    .findOne({ 'guideline.checkoutTokenHash': hashToken(token) });
  if (!lead) {
    throw HttpError.notFound('This checkout has expired. Please refresh the page and start again.');
  }
  return lead;
}

export const guidelineService = {
  /**
   * Step 1: someone fills in their details. Matches them to an existing lead by phone (often a
   * disqualified lead who was sent the link) or creates one, and records the started checkout so
   * the team can call them back if they don't pay.
   */
  async startCheckout(
    input: GuidelineCheckoutInput,
  ): Promise<GuidelineCheckoutDto & { leadId: ObjectId }> {
    const token = randomToken();
    const now = new Date();
    const key = phoneKey(input.phone);
    const existing = await collections.leads().findOne({ phoneKey: key });

    const checkout = {
      'guideline.checkoutTokenHash': hashToken(token),
      'guideline.checkoutStartedAt': now,
    };

    let lead: LeadDoc;
    if (existing) {
      const set: Record<string, unknown> = {
        ...checkout,
        name: input.name,
        phone: input.phone,
        phoneKey: key,
        businessName: input.businessName,
        updatedAt: now,
      };
      if (!existing.discovery.businessType) set['discovery.businessType'] = input.businessType;
      if (input.website && !existing.website) set.website = input.website;
      if (!existing.track) set.track = 'early_stage';
      lead = (await collections
        .leads()
        .findOneAndUpdate({ _id: existing._id }, { $set: set }, { returnDocument: 'after' }))!;
      await logActivity(lead._id, 'note', 'Opened the guideline checkout', null);
      if (reopenable.includes(lead.stage))
        lead = await changeStage(lead, 'guideline_offered', null);
    } else {
      lead = newLead(
        {
          name: input.name,
          phone: input.phone,
          businessName: input.businessName,
          website: input.website ?? '',
          source: 'guideline',
          stage: 'guideline_offered',
          track: 'early_stage',
          discovery: { businessType: input.businessType },
          guideline: {
            payment: 'unpaid',
            amount: GUIDELINE_PRICE,
            checkoutTokenHash: checkout['guideline.checkoutTokenHash'],
            checkoutStartedAt: now,
          },
        },
        now,
      );
      await collections.leads().insertOne(lead);
      await logActivity(lead._id, 'created', 'Opened the guideline checkout on the website', null);
    }

    logger.info({ leadId: lead._id.toHexString() }, 'Guideline checkout started');
    return { token, price: GUIDELINE_PRICE, leadId: lead._id };
  },

  /** Step 2: they sent the money and tell us how. The team checks it, then confirms it. */
  async submitPayment(input: GuidelinePayInput) {
    const lead = await leadForToken(input.token);
    if (lead.guideline?.payment === 'paid') return;
    const amount = lead.guideline?.amount ?? GUIDELINE_PRICE;
    await collections.leads().updateOne(
      { _id: lead._id },
      {
        $set: {
          'guideline.payment': 'claimed',
          'guideline.amount': amount,
          'guideline.method': input.method,
          'guideline.reference': input.reference,
          'guideline.senderNumber': input.senderNumber,
          updatedAt: new Date(),
        },
      },
    );
    await logActivity(
      lead._id,
      'note',
      `Says they paid ${taka(amount)} by ${paymentMethodLabels[input.method]} from ${input.senderNumber} (transaction ${input.reference}). Check it, then confirm the payment.`,
      null,
    );
    logger.info({ leadId: lead._id.toHexString() }, 'Guideline payment submitted');
  },

  /** Step 3: after paying, they pick a time for the intake meeting. */
  async bookIntake(input: GuidelineMeetingInput) {
    const lead = await leadForToken(input.token);
    if ((lead.guideline?.payment ?? 'unpaid') === 'unpaid') {
      throw HttpError.badRequest('Please send the payment first.');
    }
    const startsAt = new Date(input.startsAt);
    const endsAt = await assertBookable(startsAt);
    const now = new Date();

    // Picking a new time replaces the one they picked before.
    await collections
      .meetings()
      .updateMany(
        { leadId: lead._id, type: 'intake', status: 'scheduled' },
        { $set: { status: 'cancelled', updatedAt: now } },
      );

    const meeting: MeetingDoc = {
      _id: new ObjectId(),
      leadId: lead._id,
      type: 'intake',
      startsAt,
      endsAt,
      status: 'scheduled',
      timeZone: input.timeZone,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await collections.meetings().insertOne(meeting);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw HttpError.conflict('Sorry, that time was just taken. Please pick another.');
      }
      throw error;
    }

    const when = new Intl.DateTimeFormat('en-US', {
      timeZone: hostTimeZone.name,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(startsAt);
    await logActivity(lead._id, 'meeting_booked', `Booked their intake meeting for ${when}`, null, {
      meetingId: meeting._id.toHexString(),
      startsAt: startsAt.toISOString(),
      type: 'intake',
    });
    await refreshNextMeeting(lead._id);
    if (['guideline_offered', 'disqualified', 'lost', 'discovery_booked'].includes(lead.stage)) {
      await changeStage(lead, 'intake_booked', null);
    }
    return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
  },
};
