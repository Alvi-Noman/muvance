import { z } from 'zod';
import { isPhone } from './booking';

/* ------------------------------------------------------------------ */
/* Payments (pay.muvance.com) and Accounts (admin)                     */
/* ------------------------------------------------------------------ */

/** What a client pays for: the dropdown on pay.muvance.com and in Accounts. */
export const paymentPurposes = [
  'monthly_service_fee',
  'trial_fee',
  'advance_monthly',
  'video_production',
  'graphic_design',
  'dollar_topup',
  'zetsales',
  'zetsite',
  'domain',
  'other',
] as const;
export type PaymentPurpose = (typeof paymentPurposes)[number];

export const paymentPurposeLabels: Record<PaymentPurpose, string> = {
  monthly_service_fee: 'Monthly Service Fee (Commission)',
  trial_fee: '7 Day Trial Fee',
  advance_monthly: 'Advance Payment for Monthly Service',
  video_production: 'Video Production',
  graphic_design: 'Graphic Design',
  dollar_topup: 'Dollar Top-up',
  zetsales: 'ZetSales Subscription',
  zetsite: 'ZetSite Subscription',
  domain: 'Domain Purchase',
  other: 'Others',
};

/**
 * requested: a payment link the team sent, not paid yet. submitted: the client says they paid and
 * gave the transaction id; someone checks the bank and confirms. paid: the money is in.
 */
export const paymentStatuses = ['requested', 'submitted', 'paid', 'rejected', 'cancelled'] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  requested: 'Not paid yet',
  submitted: 'Waiting for confirmation',
  paid: 'Paid',
  rejected: 'Not received',
  cancelled: 'Cancelled',
};

/** link: the team sent a payment link. page: paid on pay.muvance.com without a link. manual: added in Accounts. */
export const paymentSources = ['link', 'page', 'manual'] as const;
export type PaymentSource = (typeof paymentSources)[number];

export const paymentSourceLabels: Record<PaymentSource, string> = {
  link: 'Payment link',
  page: 'pay.muvance.com',
  manual: 'Added by hand',
};

export const txnMethods = ['bangla_qr', 'bank', 'cash', 'bkash', 'nagad', 'card', 'other'] as const;
export type TxnMethod = (typeof txnMethods)[number];

export const txnMethodLabels: Record<TxnMethod, string> = {
  bangla_qr: 'Bangla QR',
  bank: 'Bank transfer',
  cash: 'Cash',
  bkash: 'bKash',
  nagad: 'Nagad',
  card: 'Card',
  other: 'Other',
};

/** What clients can pay with on pay.muvance.com. */
export const onlinePaymentMethods = [
  'bangla_qr',
  'bank',
  'bkash',
  'nagad',
] as const satisfies readonly TxnMethod[];
export type OnlinePaymentMethod = (typeof onlinePaymentMethods)[number];

/** The kind of bKash or Nagad account: decides which button they press in the app. */
export const mfsAccountTypes = ['merchant', 'personal'] as const;
export type MfsAccountType = (typeof mfsAccountTypes)[number];

/** What they press in the bKash or Nagad app for each kind of account. */
export const mfsActionLabels: Record<MfsAccountType, string> = {
  merchant: 'Payment',
  personal: 'Send Money',
};

/** A bKash or Nagad number on the pay page. */
export interface MfsAccount {
  number: string;
  type: MfsAccountType;
  accountName: string;
}

/** Money in (from clients) or money out (spending). */
export const paymentDirections = ['in', 'out'] as const;
export type PaymentDirection = (typeof paymentDirections)[number];

/** "MVP-1001": the number on the invoice and the money receipt. */
export const paymentRef = (number: number) => `MVP-${number}`;

const amount = z.coerce
  .number({ error: 'Enter the amount' })
  .positive('Enter the amount')
  .max(100_000_000, 'That amount is too large')
  .transform((n) => Math.round(n * 100) / 100);
const phone = z.string().trim().max(40).refine(isPhone, 'Enter a valid phone number');
const trxId = z
  .string()
  .trim()
  .min(4, 'Enter the transaction ID from your bank app')
  .max(60, 'That transaction ID is too long');
const note = z.string().trim().max(1000).default('');
/** For "Others": what it's for. */
const detail = z.string().trim().max(200).default('');
const needsDetail = (v: { purpose?: PaymentPurpose; detail?: string }) =>
  v.purpose !== 'other' || !!v.detail?.trim();
const detailIssue = { message: 'Write what it is for', path: ['detail'] };

/* ---------------------------- Public ---------------------------- */

/** pay.muvance.com without a link: who they are, what for, and the transaction id. */
export const openPaymentSchema = z
  .object({
    phone,
    name: z.string().trim().min(2, 'Enter your name').max(100),
    businessName: z.string().trim().max(150).default(''),
    purpose: z.enum(paymentPurposes, { error: 'Pick what you are paying for' }),
    detail,
    amount,
    method: z.enum(onlinePaymentMethods),
    trxId,
    note,
  })
  .refine(needsDetail, detailIssue);
export type OpenPaymentInput = z.input<typeof openPaymentSchema>;

/** Paying a link: how, the transaction id, and the amount if the link left it open. */
export const payLinkSchema = z.object({
  method: z.enum(onlinePaymentMethods),
  trxId,
  note,
  amount: amount.optional(),
});
export type PayLinkInput = z.input<typeof payLinkSchema>;

export interface PublicPaymentMethods {
  qr: { imageUrl: string; accountName: string; bankName: string } | null;
  bank: {
    bankName: string;
    accountName: string;
    accountNo: string;
    branch: string;
    routingNo: string;
  } | null;
  bkash: MfsAccount | null;
  nagad: MfsAccount | null;
}

export interface PayConfigDto {
  methods: PublicPaymentMethods;
}

/** What the client sees for their payment (by its link). */
export interface PublicPaymentDto {
  token: string;
  ref: string;
  status: PaymentStatus;
  purpose: PaymentPurpose;
  detail: string;
  /** Null: the link leaves the amount to the client. */
  amount: number | null;
  clientName: string;
  businessName: string;
  phone: string;
  method: TxnMethod | null;
  trxId: string;
  clientNote: string;
  rejectReason: string;
  createdAt: string;
  submittedAt: string | null;
  paidAt: string | null;
  methods: PublicPaymentMethods;
}

/* ---------------------------- Admin ----------------------------- */

const clientSchema = z.object({
  name: z.string().trim().min(1, 'Enter the client name').max(100),
  phone: z.string().trim().max(40).default(''),
  businessName: z.string().trim().max(150).default(''),
});

/** A payment link for a client: from a lead, or a name and number. */
export const createPaymentLinkSchema = z
  .object({
    leadId: z.string().max(40).optional(),
    client: clientSchema.optional(),
    purpose: z.enum(paymentPurposes),
    detail,
    /** Leave out to let the client type the amount. */
    amount: amount.nullable().default(null),
    note,
  })
  .refine((v) => v.leadId || v.client, { message: 'Pick a client', path: ['leadId'] })
  .refine(needsDetail, detailIssue);
export type CreatePaymentLinkInput = z.input<typeof createPaymentLinkSchema>;

/** A transaction added by hand: cash, a direct transfer, or money spent. */
export const createTransactionSchema = z
  .object({
    direction: z.enum(paymentDirections),
    leadId: z.string().max(40).optional(),
    client: clientSchema.optional(),
    purpose: z.enum(paymentPurposes).default('other'),
    detail,
    amount,
    method: z.enum(txnMethods),
    trxId: z.string().trim().max(60).default(''),
    /** The day the money came in or went out. */
    date: z.iso.datetime(),
    note,
  })
  .refine(needsDetail, detailIssue);
export type CreateTransactionInput = z.input<typeof createTransactionSchema>;

/** Confirm it arrived, say it didn't, cancel a link, link it to a client, or fix details. */
export const updatePaymentSchema = z
  .object({
    action: z.enum(['confirm', 'reject', 'cancel', 'reopen']),
    rejectReason: z.string().trim().max(300),
    /** Link the payment to a lead (or null to unlink). */
    leadId: z.string().max(40).nullable(),
    purpose: z.enum(paymentPurposes),
    detail: z.string().trim().max(200),
    amount,
    method: z.enum(txnMethods),
    trxId: z.string().trim().max(60),
    date: z.iso.datetime(),
    note: z.string().trim().max(1000),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdatePaymentInput = z.input<typeof updatePaymentSchema>;

/** Tabs on the Accounts page. */
export const paymentViews = ['all', 'to_confirm', 'unpaid', 'received', 'out', 'closed'] as const;
export type PaymentView = (typeof paymentViews)[number];

export const paymentListQuerySchema = z.object({
  view: z.enum(paymentViews).default('all'),
  q: z.string().trim().max(100).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  purpose: z.enum(paymentPurposes).optional(),
  source: z.enum(paymentSources).optional(),
  leadId: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type PaymentListQuery = Partial<z.output<typeof paymentListQuerySchema>>;

export interface PaymentDto {
  id: string;
  ref: string;
  token: string;
  /** The client's page: pay.muvance.com/p/<token>. */
  url: string;
  direction: PaymentDirection;
  source: PaymentSource;
  status: PaymentStatus;
  purpose: PaymentPurpose;
  detail: string;
  amount: number | null;
  client: {
    leadId: string | null;
    name: string;
    phone: string;
    businessName: string;
  };
  method: TxnMethod | null;
  trxId: string;
  clientNote: string;
  note: string;
  rejectReason: string;
  /** When the money came in (or went out); before that, when it was made. */
  date: string;
  createdAt: string;
  submittedAt: string | null;
  paidAt: string | null;
  createdBy: string | null;
  confirmedBy: string | null;
}

export interface PaymentSummary {
  received: { amount: number; count: number };
  toConfirm: { amount: number; count: number };
  unpaid: { amount: number; count: number };
  spent: { amount: number; count: number };
}

export interface PaymentListDto {
  items: PaymentDto[];
  total: number;
  /** Totals for the dates and filters, whatever the tab. */
  summary: PaymentSummary;
}

/** A bKash or Nagad number: off, or a valid 11-digit number (01XXXXXXXXX). */
const mfsSettingsSchema = z
  .object({
    enabled: z.boolean(),
    number: z
      .string()
      .trim()
      .transform((v) => v.replace(/[\s-]/g, ''))
      .default(''),
    type: z.enum(mfsAccountTypes).default('merchant'),
    accountName: z.string().trim().max(100).default(''),
  })
  .default({ enabled: false, number: '', type: 'merchant', accountName: '' })
  .refine((v) => !v.enabled || /^01\d{9}$/.test(v.number), {
    message: 'Enter the 11-digit number, e.g. 01712345678',
    path: ['number'],
  });

/** Where clients pay: shown on pay.muvance.com and on invoices. */
export const paymentSettingsSchema = z.object({
  qr: z.object({
    enabled: z.boolean(),
    /** A data: URL of the QR picture, or empty to keep the one there is. */
    image: z
      .string()
      .max(900_000, 'That picture is too large')
      .refine((v) => !v || /^data:image\/(png|jpeg|webp);base64,/.test(v), 'Use a PNG or JPG')
      .default(''),
    accountName: z.string().trim().max(100).default(''),
    bankName: z.string().trim().max(100).default(''),
  }),
  bank: z.object({
    enabled: z.boolean(),
    bankName: z.string().trim().max(100).default(''),
    accountName: z.string().trim().max(100).default(''),
    accountNo: z.string().trim().max(40).default(''),
    branch: z.string().trim().max(100).default(''),
    routingNo: z.string().trim().max(20).default(''),
  }),
  bkash: mfsSettingsSchema,
  nagad: mfsSettingsSchema,
});
export type PaymentSettingsInput = z.input<typeof paymentSettingsSchema>;

export interface PaymentSettingsDto {
  qr: { enabled: boolean; imageUrl: string; accountName: string; bankName: string };
  bank: {
    enabled: boolean;
    bankName: string;
    accountName: string;
    accountNo: string;
    branch: string;
    routingNo: string;
  };
  bkash: { enabled: boolean } & MfsAccount;
  nagad: { enabled: boolean } & MfsAccount;
}

/* What the API works with once a request is checked. */
export type OpenPaymentData = z.output<typeof openPaymentSchema>;
export type PayLinkData = z.output<typeof payLinkSchema>;
export type CreatePaymentLinkData = z.output<typeof createPaymentLinkSchema>;
export type CreateTransactionData = z.output<typeof createTransactionSchema>;
export type UpdatePaymentData = z.output<typeof updatePaymentSchema>;
export type PaymentSettingsData = z.output<typeof paymentSettingsSchema>;
