import { randomBytes } from 'node:crypto';
import { ObjectId, type Filter } from 'mongodb';
import {
  can,
  txnMethodLabels,
  paymentPurposeLabels,
  paymentRef,
  paymentSourceLabels,
  paymentStatusLabels,
  type CreatePaymentLinkData,
  type CreateTransactionData,
  type OnlinePaymentMethod,
  type OpenPaymentData,
  type PayLinkData,
  type PaymentDto,
  type PaymentListDto,
  type PaymentListQuery,
  type PaymentSettingsDto,
  type PaymentSettingsData,
  type PaymentSummary,
  type PublicPaymentDto,
  type PublicPaymentMethods,
  type UpdatePaymentData,
} from '@muvance/shared';
import { env } from '@/config/env';
import { appsOf } from '@/modules/auth/account';
import { collections } from '@/db/client';
import type {
  LeadDoc,
  PaymentDoc,
  PaymentMfsSettings,
  PaymentSettingsDoc,
  UserDoc,
} from '@/db/types';
import { iso, toObjectId } from '@/lib/object-id';
import { logActivity, phoneKey } from '@/modules/leads/leads.helpers';
import { HttpError } from '@/utils/http-error';

/** The first payment is MVP-1001. */
const FIRST_NUMBER = 1000;

const TOKEN_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 14 characters from 56: far too many to guess. */
function newToken() {
  const bytes = randomBytes(14);
  return Array.from(bytes, (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join('');
}

async function nextNumber() {
  const counter = await collections
    .counters()
    .findOneAndUpdate(
      { _id: 'payments' },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
  return FIRST_NUMBER + (counter?.seq ?? 1);
}

/** Transaction ids compared without case or spaces, to spot one used twice. */
const trxKey = (trxId: string) => trxId.replace(/\s+/g, '').toUpperCase();

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ------------------------------------------------------------------ */
/* Where clients pay                                                   */
/* ------------------------------------------------------------------ */

/** Until someone changes it in Accounts: the NRB Bank Bangla QR, and no bank account yet. */
const DEFAULT_SETTINGS: Omit<PaymentSettingsDoc, 'updatedAt' | 'updatedBy'> = {
  _id: 'pay',
  qr: { enabled: true, image: '', accountName: 'Md. Israfil Alam', bankName: 'NRB Bank' },
  bank: {
    enabled: false,
    bankName: '',
    accountName: '',
    accountNo: '',
    branch: '',
    routingNo: '',
  },
};

const NO_MFS: PaymentMfsSettings = {
  enabled: false,
  number: '',
  type: 'merchant',
  accountName: '',
};

/** Settings with every method present (bKash and Nagad came later). */
async function loadSettings() {
  const doc = (await collections.paymentSettings().findOne({ _id: 'pay' })) ?? DEFAULT_SETTINGS;
  return { ...doc, bkash: doc.bkash ?? NO_MFS, nagad: doc.nagad ?? NO_MFS };
}

const mfsAccount = (m: PaymentMfsSettings) =>
  m.enabled && m.number ? { number: m.number, type: m.type, accountName: m.accountName } : null;

/** Refuses a method that isn't switched on (an old page, or someone poking at the API). */
async function assertMethodOn(method: OnlinePaymentMethod) {
  const methods = publicMethods(await loadSettings());
  const on = {
    bangla_qr: methods.qr,
    bank: methods.bank,
    bkash: methods.bkash,
    nagad: methods.nagad,
  };
  if (!on[method]) {
    throw HttpError.badRequest('That way of paying isn’t available. Please choose another.');
  }
}

/** The uploaded QR comes from the API; the first one ships with pay.muvance.com. */
function qrImageUrl(settings: Pick<PaymentSettingsDoc, 'qr'> & { updatedAt?: Date }) {
  return settings.qr.image
    ? `/api/pay/qr?v=${settings.updatedAt?.getTime() ?? 0}`
    : `${env.PAY_URL}/bangla-qr.png`;
}

function publicMethods(settings: Awaited<ReturnType<typeof loadSettings>>): PublicPaymentMethods {
  const { qr, bank } = settings;
  return {
    qr: qr.enabled
      ? { imageUrl: qrImageUrl(settings), accountName: qr.accountName, bankName: qr.bankName }
      : null,
    bank:
      bank.enabled && bank.accountNo
        ? {
            bankName: bank.bankName,
            accountName: bank.accountName,
            accountNo: bank.accountNo,
            branch: bank.branch,
            routingNo: bank.routingNo,
          }
        : null,
    bkash: mfsAccount(settings.bkash),
    nagad: mfsAccount(settings.nagad),
  };
}

/* ------------------------------------------------------------------ */
/* Clients                                                             */
/* ------------------------------------------------------------------ */

type ClientFields = Pick<
  PaymentDoc,
  'leadId' | 'clientName' | 'phone' | 'phoneKey' | 'businessName'
>;

const fromLead = (lead: LeadDoc): ClientFields => ({
  leadId: lead._id,
  clientName: lead.name,
  phone: lead.phone,
  phoneKey: lead.phoneKey,
  businessName: lead.businessName,
});

async function findLead(id: string) {
  const lead = await collections.leads().findOne({ _id: toObjectId(id, 'Client') });
  if (!lead) throw HttpError.notFound('That client is no longer in the CRM');
  return lead;
}

/** A lead, or a name and number (matched to a lead by phone number when there is one). */
async function resolveClient(input: {
  leadId?: string;
  client?: { name: string; phone?: string; businessName?: string };
}): Promise<ClientFields> {
  if (input.leadId) return fromLead(await findLead(input.leadId));
  const client = input.client!;
  const key = client.phone ? phoneKey(client.phone) : '';
  const lead = key.length >= 10 ? await collections.leads().findOne({ phoneKey: key }) : null;
  return {
    leadId: lead?._id ?? null,
    clientName: client.name,
    phone: client.phone ?? '',
    phoneKey: key,
    businessName: client.businessName || lead?.businessName || '',
  };
}

function blankPayment(
  now: Date,
): Omit<
  PaymentDoc,
  | '_id'
  | 'number'
  | 'token'
  | 'direction'
  | 'source'
  | 'status'
  | 'purpose'
  | 'amount'
  | 'trxKey'
  | keyof ClientFields
> {
  return {
    detail: '',
    method: null,
    trxId: '',
    clientNote: '',
    note: '',
    rejectReason: '',
    date: now,
    createdAt: now,
    updatedAt: now,
    submittedAt: null,
    paidAt: null,
    createdBy: null,
    confirmedBy: null,
  };
}

async function insert(doc: Omit<PaymentDoc, '_id' | 'number' | 'token' | 'trxKey'>) {
  const full: PaymentDoc = {
    ...doc,
    trxKey: trxKey(doc.trxId),
    _id: new ObjectId(),
    number: await nextNumber(),
    token: newToken(),
  };
  await collections.payments().insertOne(full);
  return full;
}

/** "৳5,000 for Monthly Service Fee (Commission) (MVP-1001)". */
function describe(doc: PaymentDoc) {
  const what = doc.detail
    ? `${paymentPurposeLabels[doc.purpose]}: ${doc.detail}`
    : paymentPurposeLabels[doc.purpose];
  return `৳${(doc.amount ?? 0).toLocaleString('en-US')} for ${what} (${paymentRef(doc.number)})`;
}

/* ------------------------------------------------------------------ */
/* DTOs                                                                */
/* ------------------------------------------------------------------ */

async function toDtos(docs: PaymentDoc[]): Promise<PaymentDto[]> {
  const userIds = [
    ...new Set(docs.flatMap((d) => [d.createdBy, d.confirmedBy]).filter(Boolean)),
  ] as ObjectId[];
  const users = userIds.length
    ? await collections
        .users()
        .find({ _id: { $in: userIds } }, { projection: { name: 1 } })
        .toArray()
    : [];
  const names = new Map(users.map((u) => [u._id.toHexString(), u.name]));
  const nameOf = (id: ObjectId | null) => (id ? (names.get(id.toHexString()) ?? null) : null);
  return docs.map((d) => ({
    id: d._id.toHexString(),
    ref: paymentRef(d.number),
    token: d.token,
    url: `${env.PAY_URL}/p/${d.token}`,
    direction: d.direction,
    source: d.source,
    status: d.status,
    purpose: d.purpose,
    detail: d.detail,
    amount: d.amount,
    client: {
      leadId: d.leadId?.toHexString() ?? null,
      name: d.clientName,
      phone: d.phone,
      businessName: d.businessName,
    },
    method: d.method,
    trxId: d.trxId,
    clientNote: d.clientNote,
    note: d.note,
    rejectReason: d.rejectReason,
    date: d.date.toISOString(),
    createdAt: d.createdAt.toISOString(),
    submittedAt: iso(d.submittedAt),
    paidAt: iso(d.paidAt),
    createdBy: nameOf(d.createdBy),
    confirmedBy: nameOf(d.confirmedBy),
  }));
}

function toPublic(d: PaymentDoc, methods: PublicPaymentMethods): PublicPaymentDto {
  return {
    token: d.token,
    ref: paymentRef(d.number),
    status: d.status,
    purpose: d.purpose,
    detail: d.detail,
    amount: d.amount,
    clientName: d.clientName,
    businessName: d.businessName,
    phone: d.phone,
    method: d.method,
    trxId: d.trxId,
    clientNote: d.clientNote,
    rejectReason: d.status === 'rejected' ? d.rejectReason : '',
    createdAt: d.createdAt.toISOString(),
    submittedAt: iso(d.submittedAt),
    paidAt: iso(d.paidAt),
    methods,
  };
}

/* ------------------------------------------------------------------ */
/* Lists                                                               */
/* ------------------------------------------------------------------ */

type ListQuery = PaymentListQuery;

/** Everything but the tab: dates, search, purpose, source, client. */
function baseFilter(query: ListQuery): Filter<PaymentDoc> {
  const filter: Filter<PaymentDoc> = {};
  if (query.from || query.to) {
    filter.date = {
      ...(query.from && { $gte: new Date(query.from) }),
      ...(query.to && { $lt: new Date(query.to) }),
    };
  }
  if (query.purpose) filter.purpose = query.purpose;
  if (query.source) filter.source = query.source;
  if (query.leadId) filter.leadId = toObjectId(query.leadId, 'Client');
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q), 'i');
    const digits = query.q.replace(/\D/g, '');
    const number = /^(mvp-?)?\d{4,}$/i.test(query.q.trim()) ? Number(digits) : null;
    filter.$or = [
      { clientName: rx },
      { businessName: rx },
      { phone: rx },
      { trxId: rx },
      { detail: rx },
      { note: rx },
      { clientNote: rx },
      ...(digits.length >= 4 ? [{ phoneKey: new RegExp(escapeRegex(digits)) }] : []),
      ...(number ? [{ number }] : []),
    ];
  }
  return filter;
}

const viewFilters: Record<NonNullable<ListQuery['view']>, Filter<PaymentDoc>> = {
  all: {},
  to_confirm: { status: 'submitted' },
  unpaid: { status: 'requested' },
  received: { direction: 'in', status: 'paid' },
  out: { direction: 'out' },
  closed: { status: { $in: ['rejected', 'cancelled'] } },
};

async function summarize(filter: Filter<PaymentDoc>): Promise<PaymentSummary> {
  const groups = await collections
    .payments()
    .aggregate<{ _id: { direction: string; status: string }; amount: number; count: number }>([
      { $match: filter },
      {
        $group: {
          _id: { direction: '$direction', status: '$status' },
          amount: { $sum: { $ifNull: ['$amount', 0] } },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();
  const pick = (direction: string, status: string) => {
    const g = groups.find((x) => x._id.direction === direction && x._id.status === status);
    return { amount: g?.amount ?? 0, count: g?.count ?? 0 };
  };
  return {
    received: pick('in', 'paid'),
    toConfirm: pick('in', 'submitted'),
    unpaid: pick('in', 'requested'),
    spent: pick('out', 'paid'),
  };
}

async function findPayment(id: string) {
  const doc = await collections.payments().findOne({ _id: toObjectId(id, 'Payment') });
  if (!doc) throw HttpError.notFound('Payment not found');
  return doc;
}

const csvCell = (value: string | number) => {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const formatDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/* ------------------------------------------------------------------ */
/* Service                                                             */
/* ------------------------------------------------------------------ */

export const paymentsService = {
  /* ----------------------------- Public ----------------------------- */

  async config() {
    return { methods: publicMethods(await loadSettings()) };
  },

  /** The uploaded QR picture. */
  async qrImage() {
    const settings = await loadSettings();
    const match = /^data:(image\/[a-z]+);base64,(.+)$/.exec(settings.qr.image);
    if (!match) throw HttpError.notFound('No QR picture');
    return { type: match[1]!, data: Buffer.from(match[2]!, 'base64') };
  },

  async getPublic(token: string) {
    const doc = await collections.payments().findOne({ token, direction: 'in' });
    if (!doc)
      throw HttpError.notFound('This payment link is not valid. Ask Muvance for a new one.');
    return toPublic(doc, publicMethods(await loadSettings()));
  },

  /** Paid on pay.muvance.com without a link. Matched to a client by phone number. */
  async payOpen(input: OpenPaymentData) {
    await assertMethodOn(input.method);
    const now = new Date();
    const client = await resolveClient({
      client: { name: input.name, phone: input.phone, businessName: input.businessName },
    });
    const doc = await insert({
      ...blankPayment(now),
      ...client,
      direction: 'in',
      source: 'page',
      status: 'submitted',
      purpose: input.purpose,
      detail: input.detail,
      amount: input.amount,
      method: input.method,
      trxId: input.trxId,
      clientNote: input.note,
      submittedAt: now,
    });
    return { token: doc.token };
  },

  /** Paying a link: the transaction id, for the team to check. */
  async payLink(token: string, input: PayLinkData) {
    const doc = await collections.payments().findOne({ token, direction: 'in' });
    if (!doc)
      throw HttpError.notFound('This payment link is not valid. Ask Muvance for a new one.');
    if (doc.status === 'paid') throw HttpError.conflict('This is already paid.');
    if (doc.status === 'cancelled') {
      throw HttpError.conflict('This payment link was cancelled. Ask Muvance for a new one.');
    }
    if (doc.status === 'submitted') {
      throw HttpError.conflict('We already have your payment and are checking it.');
    }
    await assertMethodOn(input.method);
    const amount = doc.amount ?? input.amount;
    if (!amount) throw HttpError.badRequest('Enter the amount you paid');
    const now = new Date();
    await collections.payments().updateOne(
      { _id: doc._id, status: { $in: ['requested', 'rejected'] } },
      {
        $set: {
          status: 'submitted',
          amount,
          method: input.method,
          trxId: input.trxId,
          trxKey: trxKey(input.trxId),
          clientNote: input.note,
          rejectReason: '',
          submittedAt: now,
          updatedAt: now,
        },
      },
    );
    return this.getPublic(token);
  },

  /* ------------------------------ Admin ----------------------------- */

  async list(query: ListQuery): Promise<PaymentListDto> {
    const base = baseFilter(query);
    const filter = { ...base, ...viewFilters[query.view ?? 'all'] };
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const [docs, total, summary] = await Promise.all([
      collections
        .payments()
        .find(filter)
        .sort({ date: -1, number: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
      collections.payments().countDocuments(filter),
      summarize(base),
    ]);
    return { items: await toDtos(docs), total, summary };
  },

  /**
   * The payment links this person made, newest first: all that someone who may make links,
   * but not see Accounts, gets to see. Optionally only those for one lead.
   */
  async myLinks(actor: UserDoc, leadId?: string): Promise<PaymentDto[]> {
    const docs = await collections
      .payments()
      .find({
        createdBy: actor._id,
        source: 'link',
        ...(leadId && ObjectId.isValid(leadId) && { leadId: new ObjectId(leadId) }),
      })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    return toDtos(docs);
  },

  /** Other payments with the same transaction id: a sign of a mistake or a reused id. */
  async duplicates(id: string) {
    const doc = await findPayment(id);
    const key = trxKey(doc.trxId);
    if (!key) return [];
    const others = await collections
      .payments()
      .find({ _id: { $ne: doc._id }, trxKey: key })
      .toArray();
    return others.map((o) => ({ id: o._id.toHexString(), ref: paymentRef(o.number) }));
  },

  async exportCsv(query: ListQuery) {
    const base = baseFilter(query);
    const docs = await collections
      .payments()
      .find({ ...base, ...viewFilters[query.view ?? 'all'] })
      .sort({ date: -1, number: -1 })
      .limit(20_000)
      .toArray();
    const header = [
      'Date',
      'Ref',
      'In/Out',
      'Status',
      'Client',
      'Business',
      'Phone',
      'Purpose',
      'Detail',
      'Amount (BDT)',
      'Method',
      'Transaction ID',
      'Source',
      'Client note',
      'Team note',
    ];
    const rows = docs.map((d) => [
      formatDay.format(d.date),
      paymentRef(d.number),
      d.direction === 'in' ? 'In' : 'Out',
      paymentStatusLabels[d.status],
      d.clientName,
      d.businessName,
      d.phone,
      paymentPurposeLabels[d.purpose],
      d.detail,
      d.amount ?? '',
      d.method ? txnMethodLabels[d.method] : '',
      d.trxId,
      paymentSourceLabels[d.source],
      d.clientNote,
      d.note,
    ]);
    return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  },

  async createLink(input: CreatePaymentLinkData, actor: UserDoc) {
    const now = new Date();
    // Without the Admin CRM they type the client themselves, and learn nothing from the leads.
    const seesLeads = appsOf(actor).admin;
    if (input.leadId && !seesLeads) {
      throw HttpError.forbidden("Type the client's name and number instead of picking a lead.");
    }
    const client = await resolveClient(input);
    if (!seesLeads) client.businessName = input.client?.businessName ?? '';
    const doc = await insert({
      ...blankPayment(now),
      ...client,
      direction: 'in',
      source: 'link',
      status: 'requested',
      purpose: input.purpose,
      detail: input.detail,
      amount: input.amount,
      note: input.note,
      createdBy: actor._id,
    });
    return (await toDtos([doc]))[0]!;
  },

  async createTransaction(input: CreateTransactionData, actor: UserDoc) {
    const now = new Date();
    const date = new Date(input.date);
    const client =
      input.leadId || input.client
        ? await resolveClient(input)
        : { leadId: null, clientName: '', phone: '', phoneKey: '', businessName: '' };
    const doc = await insert({
      ...blankPayment(now),
      ...client,
      direction: input.direction,
      source: 'manual',
      status: 'paid',
      purpose: input.purpose,
      detail: input.detail,
      amount: input.amount,
      method: input.method,
      trxId: input.trxId,
      note: input.note,
      date,
      paidAt: date,
      createdBy: actor._id,
      confirmedBy: actor._id,
    });
    if (doc.direction === 'in' && doc.leadId) {
      await logActivity(doc.leadId, 'updated', `Payment received: ${describe(doc)}`, actor._id);
    }
    return (await toDtos([doc]))[0]!;
  },

  async update(id: string, input: UpdatePaymentData, actor: UserDoc) {
    const doc = await findPayment(id);
    const now = new Date();
    const set: Partial<PaymentDoc> = { updatedAt: now };

    if (input.leadId !== undefined) {
      if (input.leadId === null) set.leadId = null;
      else {
        const lead = await findLead(input.leadId);
        set.leadId = lead._id;
        if (!doc.clientName) set.clientName = lead.name;
        if (!doc.phone) {
          set.phone = lead.phone;
          set.phoneKey = lead.phoneKey;
        }
        if (!doc.businessName) set.businessName = lead.businessName;
      }
    }
    if (input.purpose) set.purpose = input.purpose;
    if (input.detail !== undefined) set.detail = input.detail;
    if (input.amount !== undefined) set.amount = input.amount;
    if (input.method) set.method = input.method;
    if (input.trxId !== undefined) {
      set.trxId = input.trxId;
      set.trxKey = trxKey(input.trxId);
    }
    if (input.note !== undefined) set.note = input.note;
    if (input.date && doc.status === 'paid') {
      set.date = new Date(input.date);
      set.paidAt = set.date;
    }
    if ((set.purpose ?? doc.purpose) === 'other' && !(set.detail ?? doc.detail).trim()) {
      throw HttpError.badRequest('Write what it is for');
    }

    let confirmed = false;
    switch (input.action) {
      case 'confirm': {
        if (doc.status === 'paid') throw HttpError.conflict('This is already marked as paid.');
        if (doc.status === 'cancelled') throw HttpError.conflict('Reopen it first.');
        if (!(set.amount ?? doc.amount)) throw HttpError.badRequest('Enter the amount first');
        const paidAt = input.date ? new Date(input.date) : now;
        Object.assign(set, {
          status: 'paid',
          paidAt,
          date: paidAt,
          confirmedBy: actor._id,
          rejectReason: '',
        });
        confirmed = true;
        break;
      }
      case 'reject':
        if (doc.status !== 'submitted') {
          throw HttpError.conflict(
            'Only payments waiting for confirmation can be marked not received.',
          );
        }
        Object.assign(set, { status: 'rejected', rejectReason: input.rejectReason ?? '' });
        break;
      case 'cancel':
        if (doc.status === 'paid') throw HttpError.conflict('Paid payments can’t be cancelled.');
        set.status = 'cancelled';
        break;
      case 'reopen':
        if (doc.status === 'requested' || doc.status === 'submitted') break;
        if (doc.direction === 'out')
          throw HttpError.badRequest('Edit or delete money out instead.');
        Object.assign(set, {
          status: doc.trxId ? 'submitted' : 'requested',
          paidAt: null,
          date: doc.createdAt,
          confirmedBy: null,
          rejectReason: '',
        });
        break;
    }

    await collections.payments().updateOne({ _id: doc._id }, { $set: set });
    const updated = (await collections.payments().findOne({ _id: doc._id }))!;
    if (confirmed && updated.direction === 'in' && updated.leadId) {
      await logActivity(
        updated.leadId,
        'updated',
        `Payment received: ${describe(updated)}`,
        actor._id,
      );
    }
    return (await toDtos([updated]))[0]!;
  },

  /** Unpaid ones go with Accounts access; paid ones only for owners and admins. */
  async remove(id: string, actor: UserDoc) {
    const doc = await findPayment(id);
    if (doc.status === 'paid' && !can(actor.role, 'settings:manage')) {
      throw HttpError.forbidden('Only an owner or admin can delete a paid transaction.');
    }
    await collections.payments().deleteOne({ _id: doc._id });
  },

  async settings(): Promise<PaymentSettingsDto> {
    const s = await loadSettings();
    return {
      qr: {
        enabled: s.qr.enabled,
        imageUrl: qrImageUrl(s),
        accountName: s.qr.accountName,
        bankName: s.qr.bankName,
      },
      bank: { ...s.bank },
      bkash: { ...s.bkash },
      nagad: { ...s.nagad },
    };
  },

  async saveSettings(input: PaymentSettingsData, actor: UserDoc): Promise<PaymentSettingsDto> {
    const current = await loadSettings();
    if (input.qr.enabled && !input.qr.accountName) {
      throw HttpError.badRequest('Add the account name shown on the QR');
    }
    if (input.bank.enabled && (!input.bank.accountNo || !input.bank.bankName)) {
      throw HttpError.badRequest('Add the bank name and account number, or turn bank transfer off');
    }
    await collections.paymentSettings().updateOne(
      { _id: 'pay' },
      {
        $set: {
          qr: {
            enabled: input.qr.enabled,
            image: input.qr.image || current.qr.image,
            accountName: input.qr.accountName ?? '',
            bankName: input.qr.bankName ?? '',
          },
          bank: {
            enabled: input.bank.enabled,
            bankName: input.bank.bankName ?? '',
            accountName: input.bank.accountName ?? '',
            accountNo: input.bank.accountNo ?? '',
            branch: input.bank.branch ?? '',
            routingNo: input.bank.routingNo ?? '',
          },
          bkash: input.bkash,
          nagad: input.nagad,
          updatedAt: new Date(),
          updatedBy: actor._id,
        },
      },
      { upsert: true },
    );
    return this.settings();
  },
};
