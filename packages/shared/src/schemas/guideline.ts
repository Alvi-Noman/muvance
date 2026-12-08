import { z } from 'zod';

/**
 * The Growth Guideline checkout at muvance.com/guideline: details, then payment (bKash, Nagad or
 * bank, checked by hand), then they pick a time for the intake meeting.
 */

const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s\-().]{7,20}$/, 'Please enter a valid phone number');

/** Step 1: who they are. Saving this starts the checkout (and shows up if they leave). */
export const guidelineCheckoutSchema = z.object({
  name: z.string().trim().min(1, 'Please enter your name').max(100),
  phone,
  businessName: z.string().trim().min(1, 'Please enter your business name').max(150),
  /** What they sell or plan to sell. */
  businessType: z.string().trim().min(1, 'Tell us what you sell').max(200),
  /** Optional: Facebook page or website. */
  website: z.string().trim().max(200).optional(),
  visitorId: z.uuid().optional(),
  recordingId: z.uuid().optional(),
});

/** The methods the checkout offers (cash and "other" are for payments recorded in the admin). */
export const checkoutPaymentMethods = ['bkash', 'nagad', 'bank'] as const;
export type CheckoutPaymentMethod = (typeof checkoutPaymentMethods)[number];

/** Step 2: they sent the money and tell us how, so it can be checked. */
export const guidelinePaySchema = z.object({
  token: z.string().min(20).max(100),
  method: z.enum(checkoutPaymentMethods),
  /** The number (or account) they paid from. */
  senderNumber: z.string().trim().min(4, 'Enter the number or account you paid from').max(40),
  /** bKash / Nagad transaction id, or the bank reference. */
  reference: z
    .string()
    .trim()
    .min(4, 'Enter the transaction ID')
    .max(60)
    .regex(/^[\w\-/ .#]+$/, 'Use letters and numbers only'),
});

/** Step 3: they pick a time for the intake meeting. */
export const guidelineMeetingSchema = z.object({
  token: z.string().min(20).max(100),
  startsAt: z.iso.datetime(),
  timeZone: z.string().trim().min(1).max(64),
});

export type GuidelineCheckoutInput = z.infer<typeof guidelineCheckoutSchema>;
export type GuidelinePayInput = z.infer<typeof guidelinePaySchema>;
export type GuidelineMeetingInput = z.infer<typeof guidelineMeetingSchema>;

export interface GuidelineCheckoutDto {
  /** Proves it's the same visitor in the next steps. Kept in the browser, never shown. */
  token: string;
  price: number;
}
