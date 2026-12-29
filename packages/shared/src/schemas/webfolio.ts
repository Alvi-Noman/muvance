import { z } from 'zod';
import { isPhone } from './booking';

/**
 * Booking a call on webfolio.muvance.com, for the 10k website service. The reference is a site
 * they like. It's optional and free text: a rough answer ("the bakery one") is still useful.
 */
export const createWebfolioBookingSchema = z.object({
  name: z.string().trim().min(1, 'Please enter your name').max(100),
  businessName: z.string().trim().min(1, 'Please enter your business name').max(150),
  phone: z.string().trim().refine(isPhone, 'Please enter a valid phone number'),
  reference: z.string().trim().max(500, 'That link is too long').default(''),
  /** Slot start as an ISO 8601 UTC timestamp, exactly as returned by the availability API. */
  startsAt: z.iso.datetime(),
  /** The visitor's IANA time zone. */
  timeZone: z.string().trim().min(1).max(64),
});
export type CreateWebfolioBookingInput = z.output<typeof createWebfolioBookingSchema>;
