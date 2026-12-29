import { ObjectId } from 'mongodb';
import type { CreateWebfolioBookingInput } from '@muvance/shared';
import { collections, isDuplicateKeyError } from '@/db/client';
import type { MeetingDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { assertBookable } from '@/modules/bookings/bookings.service';
import { devicesService } from '@/modules/devices/devices.service';
import {
  changeStage,
  logActivity,
  newLead,
  phoneKey,
  refreshNextMeeting,
} from '@/modules/leads/leads.helpers';
import { HttpError } from '@/utils/http-error';

export const webfolioService = {
  /**
   * Books a call about a website. A new phone number becomes a lead in "10k Website". Someone
   * already in the CRM keeps their details and stage (unless they were lost or to requalify) and
   * is listed under 10k Website leads as well.
   */
  async book(input: CreateWebfolioBookingInput) {
    const startsAt = new Date(input.startsAt);
    const endsAt = await assertBookable(startsAt, 'webfolio');

    const now = new Date();
    const existing = await collections.leads().findOne({ phoneKey: phoneKey(input.phone) });
    const leadId = existing?._id ?? new ObjectId();
    const meeting: MeetingDoc = {
      _id: new ObjectId(),
      leadId,
      type: 'webfolio',
      calendar: 'webfolio',
      startsAt,
      endsAt,
      status: 'scheduled',
      timeZone: input.timeZone,
      createdAt: now,
      updatedAt: now,
    };
    try {
      // The unique index on calendar + start time is the atomic "is it free?" check.
      await collections.meetings().insertOne(meeting);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw HttpError.conflict('Sorry, that time was just taken. Please pick another.');
      }
      throw error;
    }

    // Booking again without a reference keeps the one they gave before.
    const reference = input.reference || existing?.webfolio?.reference || '';
    const webfolio = { reference, bookedAt: now };
    if (existing) {
      const reopen = existing.stage === 'lost' || existing.stage === 'disqualified';
      await collections.leads().updateOne(
        { _id: leadId },
        {
          $set: { webfolio, updatedAt: now, ...(reopen && { source: 'webfolio' as const }) },
        },
      );
      if (reopen) await changeStage(existing, 'website_lead', null);
    } else {
      await collections.leads().insertOne(
        newLead(
          {
            _id: leadId,
            name: input.name,
            phone: input.phone,
            businessName: input.businessName,
            source: 'webfolio',
            stage: 'website_lead',
            webfolio,
          },
          now,
        ),
      );
      await logActivity(leadId, 'created', 'Booked a website call from Webfolio', null);
    }

    await logActivity(
      leadId,
      'meeting_booked',
      [
        `Booked a 10k Website call as ${input.name}, ${input.businessName}`,
        input.reference && `Reference: ${input.reference}`,
      ]
        .filter(Boolean)
        .join('. '),
      null,
      { meetingId: meeting._id.toHexString(), startsAt: startsAt.toISOString(), type: 'webfolio' },
    );
    await refreshNextMeeting(leadId);

    logger.info({ leadId: leadId.toHexString(), startsAt }, 'New website call booked');
    // Not awaited: the visitor shouldn't wait on, or be affected by, the phone alert.
    void devicesService.notifyWebsiteLead({
      id: leadId.toHexString(),
      name: input.name,
      businessName: input.businessName,
      startsAt,
    });
    return {
      id: meeting._id.toHexString(),
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    };
  },
};
