import { z } from 'zod';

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
  })
  .refine((v) => v.history.length > 0 || UNFINISHED_FIELDS.some((f) => v[f]), 'Nothing typed yet');

export type TypedEntry = z.output<typeof typedEntrySchema>;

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
}

export type UnfinishedBookingInput = z.input<typeof unfinishedBookingInputSchema>;
export type UnfinishedBookingData = z.output<typeof unfinishedBookingInputSchema>;
