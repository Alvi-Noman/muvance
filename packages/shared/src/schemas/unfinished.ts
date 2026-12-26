import { z } from 'zod';
import { callOutcomes, type CallOutcome } from './crm';
import { metaEventIdSchema } from './tracking';

export const UNFINISHED_FIELDS = [
  'name',
  'phone',
  'businessName',
  'website',
  'monthlySales',
  'message',
] as const;
export type UnfinishedField = (typeof UNFINISHED_FIELDS)[number];

/** Saved as typed, however odd: too-long text is cut, so it never loses the rest of the form. */
const typed = (max: number) =>
  z
    .string()
    .default('')
    .transform((v) => v.trim().slice(0, max));

/** One thing they typed into a field, kept even after they change it. */
const typedEntrySchema = z.object({
  field: z.enum(UNFINISHED_FIELDS),
  value: z.string().transform((v) => v.slice(0, 500)),
  at: z.iso.datetime(),
  /** They left the field (or pressed Book) with this in it, rather than just pausing. */
  done: z.boolean(),
  /** They pressed Book with this in it. */
  pressed: z.boolean().optional(),
});

/** What the booking form sends while someone fills it in, before (or without) booking. */
export const unfinishedBookingInputSchema = z
  .object({
    /** Made by the browser for this filling-in of the form, so updates replace each other. */
    id: z.uuid(),
    visitorId: z.uuid().optional(),
    recordingId: z.uuid().optional(),
    name: typed(100),
    phone: typed(40),
    businessName: typed(150),
    website: typed(200),
    monthlySales: typed(100),
    message: typed(2000),
    /** Everything typed so far, oldest first, including what they later changed. */
    history: z.array(typedEntrySchema).max(60).default([]),
    /** They pressed Book at least once. */
    attempted: z.boolean().default(false),
    /** The call time they had picked. */
    startsAt: z.iso.datetime().optional(),
    timeZone: z.string().trim().max(64).optional(),
    /** Their sales were under the minimum, so the form showed them the Growth Starter offer. */
    offerShown: z.boolean().default(false),
  })
  .refine((v) => v.history.length > 0 || UNFINISHED_FIELDS.some((f) => v[f]), 'Nothing typed yet');

export type TypedEntry = z.output<typeof typedEntrySchema>;

/** The Growth Starter plan, offered to businesses under the sales minimum. Taka a month. */
export const GROWTH_STARTER_PRICE = 8000;

/** What they pressed on the offer: "সার্ভিসটি নিতে চাই" or "আমার বাজেট এই মুহূর্তে কম". */
export const offerChoices = ['interested', 'budget_low'] as const;
export type OfferChoice = (typeof offerChoices)[number];

/** Sent when they press one of the offer's buttons, with the form as it stands. */
export const offerChoiceInputSchema = z.object({
  draft: unfinishedBookingInputSchema,
  choice: z.enum(offerChoices),
  /** Shared with the website's Pixel "Lead" event, so Meta counts an interested person once. */
  eventId: metaEventIdSchema.optional(),
});
export type OfferChoiceInput = z.input<typeof offerChoiceInputSchema>;
export type OfferChoiceData = z.output<typeof offerChoiceInputSchema>;

/**
 * Where the team is with someone from Under 4 lac, after the first call: a meeting booked, the
 * payment to receive, or not interested. Paid is worked out from the payment itself.
 */
export const growthStages = ['meeting', 'payment', 'lost'] as const;
export type GrowthStage = (typeof growthStages)[number];

/** A meeting with them, booked from Under 4 lac (it makes them a lead, tagged Growth Starter). */
export const growthMeetingSchema = z.object({
  startsAt: z.iso.datetime(),
  durationMinutes: z.number().int().min(15).max(180).default(30),
  notes: z.string().trim().max(2000).optional(),
});
export type GrowthMeetingInput = z.input<typeof growthMeetingSchema>;
export type GrowthMeetingData = z.output<typeof growthMeetingSchema>;

/** Ready to pay, not interested, or back to "to call" (null). */
export const growthStageSchema = z.object({ stage: z.enum(growthStages).nullable() });
export type GrowthStageInput = z.infer<typeof growthStageSchema>;

export interface GrowthProgressDto {
  /** paid: they were ready to pay and a payment from them has been confirmed since. */
  stage: GrowthStage | 'paid';
  at: string;
  by: string;
  /** The meeting booked for them, if any. */
  meetingAt: string | null;
}

/** The offer, as the team sees it. */
export interface UnfinishedOfferDto {
  shownAt: string;
  /** null: they saw it and pressed neither button. */
  choice: OfferChoice | null;
  choiceAt: string | null;
}

export interface UnfinishedBookingDto {
  id: string;
  name: string;
  /** As typed: may be empty or incomplete. */
  phone: string;
  businessName: string;
  website: string;
  monthlySales: string;
  message: string;
  history: TypedEntry[];
  attempted: boolean;
  /** Monthly sales were (or first were) at or under the minimum. */
  lowSales: boolean;
  /** Got as far as the website field and has no site of their own. */
  noWebsite: boolean;
  startsAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Their recorded visit, to watch what they did. */
  recordingId: string | null;
  /** Someone already in the CRM with this phone number. */
  existingLead: { id: string; name: string } | null;
  /** Calls the team made to them, oldest first. */
  calls: UnfinishedCallDto[];
  /** Set once the form showed them the Growth Starter offer. */
  offer: UnfinishedOfferDto | null;
  /** The lead made for them from Under 4 lac (for a meeting or a payment). */
  leadId: string | null;
  /** Under 4 lac: where the team is with them after the first call. */
  growth: GrowthProgressDto | null;
}

export interface UnfinishedCallDto {
  outcome: CallOutcome;
  note: string;
  by: string;
  at: string;
}

/** The admin list: a search, and when they started the form (ISO times, both optional). */
export const unfinishedListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  /** yes: the team has called them. no: nobody has yet. */
  called: z.enum(['yes', 'no']).optional(),
});
export type UnfinishedListQuery = Partial<z.output<typeof unfinishedListQuerySchema>>;

/** A call to someone who didn't finish booking. */
export const logUnfinishedCallSchema = z
  .object({
    outcome: z.enum(callOutcomes),
    note: z.string().trim().max(1000).default(''),
  })
  .refine((v) => v.outcome !== 'other' || v.note.length > 0, {
    message: 'Write what happened',
    path: ['note'],
  });
export type LogUnfinishedCallInput = z.input<typeof logUnfinishedCallSchema>;
export type LogUnfinishedCallData = z.output<typeof logUnfinishedCallSchema>;

export type UnfinishedBookingInput = z.input<typeof unfinishedBookingInputSchema>;
export type UnfinishedBookingData = z.output<typeof unfinishedBookingInputSchema>;
