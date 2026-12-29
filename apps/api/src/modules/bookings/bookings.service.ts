import { ObjectId } from 'mongodb';
import type {
  Availability,
  AvailabilitySettings,
  CreateBookingInput,
  MeetingCalendar,
} from '@muvance/shared';
import { isWebsiteLead } from '@muvance/shared';
import { hostTimeZone } from '@/config/booking';
import { collections, isDuplicateKeyError } from '@/db/client';
import type { MeetingDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { devicesService } from '@/modules/devices/devices.service';
import {
  calendarFilter,
  changeStage,
  logActivity,
  newLead,
  overlapsScheduledMeeting,
  phoneKey,
  refreshNextMeeting,
} from '@/modules/leads/leads.helpers';
import { overlapsAny, settingsService, type Window } from '@/modules/settings/settings.service';
import { HttpError } from '@/utils/http-error';

const MINUTE = 60_000;

/**
 * Every slot start (UTC ISO) allowed by the weekly hours, from now until `daysAhead`,
 * leaving out any slot that overlaps a blocked time.
 */
function candidateSlots(rules: AvailabilitySettings, blocked: Window[], now = new Date()) {
  const offset = hostTimeZone.utcOffsetMinutes * MINUTE;
  const earliest = now.getTime() + rules.minNoticeHours * 60 * MINUTE;
  const length = rules.durationMinutes * MINUTE;
  // "Today" in the host time zone, as a UTC-midnight date we can step through by day.
  const hostToday = new Date(now.getTime() + offset);
  const slots: string[] = [];

  for (let day = 0; day <= rules.daysAhead; day++) {
    const date = new Date(
      Date.UTC(hostToday.getUTCFullYear(), hostToday.getUTCMonth(), hostToday.getUTCDate() + day),
    );
    const hours = rules.weekly[date.getUTCDay()];
    if (!hours?.open) continue;
    for (let m = hours.firstStart; m <= hours.lastStart; m += rules.slotIntervalMinutes) {
      // Host wall-clock time -> UTC instant.
      const start = date.getTime() + m * MINUTE - offset;
      if (start >= earliest && !overlapsAny(start, start + length, blocked)) {
        slots.push(new Date(start).toISOString());
      }
    }
  }
  return slots;
}

/** Splits candidate slots by whether they overlap a scheduled meeting (including ones you set). */
async function slotsByStatus(rules: AvailabilitySettings, calendar: MeetingCalendar) {
  const candidates = candidateSlots(rules, await settingsService.blockedWindows());
  if (!candidates.length) return { slots: [], bookedSlots: [] };
  const windowStart = new Date(candidates[0]!);
  const windowEnd = new Date(Date.parse(candidates.at(-1)!) + rules.durationMinutes * MINUTE);
  const busy = await collections
    .meetings()
    .find(
      {
        // Each calendar has its own booked times: they don't take each other's.
        ...calendarFilter(calendar),
        status: 'scheduled',
        startsAt: { $lt: windowEnd },
        endsAt: { $gt: windowStart },
      },
      { projection: { startsAt: 1, endsAt: 1 } },
    )
    .toArray();
  const isBooked = (slot: string) => {
    const start = Date.parse(slot);
    const end = start + rules.durationMinutes * MINUTE;
    return busy.some((m) => m.startsAt.getTime() < end && m.endsAt.getTime() > start);
  };
  return {
    slots: candidates.filter((slot) => !isBooked(slot)),
    bookedSlots: candidates.filter(isBooked),
  };
}

/**
 * Checks that a time from the website is still bookable (inside the booking hours and free),
 * and returns when that call would end.
 */
export async function assertBookable(startsAt: Date, calendar: MeetingCalendar = 'main') {
  const rules = await settingsService.getAvailability();
  const endsAt = new Date(startsAt.getTime() + rules.durationMinutes * MINUTE);
  if (
    !candidateSlots(rules, await settingsService.blockedWindows()).includes(
      startsAt.toISOString(),
    ) ||
    (await overlapsScheduledMeeting(startsAt, endsAt, undefined, calendar))
  ) {
    throw HttpError.conflict('Sorry, that time is no longer available. Please pick another.');
  }
  return endsAt;
}

export const bookingsService = {
  /** Every calendar shares the weekly hours and blocked times set in the admin. */
  async getAvailability(calendar: MeetingCalendar = 'main'): Promise<Availability> {
    const rules = await settingsService.getAvailability();
    return {
      durationMinutes: rules.durationMinutes,
      hostTimeZone: hostTimeZone.name,
      ...(await slotsByStatus(rules, calendar)),
    };
  },

  /**
   * Books a discovery call from the public website. A new phone number creates a lead in
   * "Discovery booked". A repeat booking joins the existing lead; if that lead was lost (for
   * example after a no-show), it's re-opened so they can try again.
   */
  async create(input: CreateBookingInput) {
    const startsAt = new Date(input.startsAt);
    const endsAt = await assertBookable(startsAt);

    const now = new Date();
    const existing = await collections.leads().findOne({ phoneKey: phoneKey(input.phone) });
    const leadId = existing?._id ?? new ObjectId();

    const meeting: MeetingDoc = {
      _id: new ObjectId(),
      leadId,
      type: 'discovery',
      startsAt,
      endsAt,
      status: 'scheduled',
      timeZone: input.timeZone,
      createdAt: now,
      updatedAt: now,
    };
    try {
      // The unique index on scheduled start times makes this the atomic "is it free?" check.
      await collections.meetings().insertOne(meeting);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw HttpError.conflict('Sorry, that time was just taken. Please pick another.');
      }
      throw error;
    }

    const details = {
      name: input.name,
      phone: input.phone,
      phoneKey: phoneKey(input.phone),
      businessName: input.businessName,
      website: input.website,
      monthlySales: input.monthlySales,
    };

    if (existing) {
      await collections.leads().updateOne(
        { _id: leadId },
        {
          $set: { ...details, ...(input.message && { message: input.message }), updatedAt: now },
        },
      );
      // A 10k Website lead who books a Muvance call joins the main leads too.
      if (isWebsiteLead(existing)) {
        await collections.leads().updateOne({ _id: leadId }, { $set: { source: 'website' } });
        await changeStage(existing, 'discovery_booked', null);
      } else if (existing.stage === 'lost' || existing.stage === 'disqualified') {
        await changeStage(existing, 'discovery_booked', null);
      }
    } else {
      await collections
        .leads()
        .insertOne(
          newLead(
            { ...details, _id: leadId, source: 'website', message: input.message ?? '' },
            now,
          ),
        );
      await logActivity(leadId, 'created', 'Booked a discovery call from the website', null);
    }

    await logActivity(
      leadId,
      'meeting_booked',
      input.message
        ? `Booked a discovery call. Their note: “${input.message}”`
        : 'Booked a discovery call',
      null,
      { meetingId: meeting._id.toHexString(), startsAt: startsAt.toISOString(), type: 'discovery' },
    );
    await refreshNextMeeting(leadId);

    logger.info(
      { leadId: leadId.toHexString(), startsAt, business: input.businessName },
      'New call booked',
    );
    // Not awaited: the visitor shouldn't wait on, or be affected by, the phone alert.
    void devicesService.notifyNewLead({
      id: leadId.toHexString(),
      website: input.website,
      monthlySales: input.monthlySales,
      startsAt,
    });
    return {
      leadId,
      booking: {
        id: meeting._id.toHexString(),
        startsAt: meeting.startsAt.toISOString(),
        endsAt: meeting.endsAt.toISOString(),
      },
    };
  },
};
