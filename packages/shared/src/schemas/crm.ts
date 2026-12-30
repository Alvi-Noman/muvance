import { z } from 'zod';
import { isWebsite, WEBSITE_ERROR, withTaka } from './booking';

/* ------------------------------------------------------------------ */
/* Roles & permissions                                                 */
/* ------------------------------------------------------------------ */

export const roles = ['owner', 'admin', 'member', 'accountant', 'viewer'] as const;
export type Role = (typeof roles)[number];

export const permissions = [
  'leads:read',
  'leads:write',
  'leads:delete',
  'leads:export',
  'team:manage',
  'settings:manage',
  /** See the team's work activity in Muvance Browser, and get its alerts. */
  'activity:view',
  /** See Accounts: payments, payment links and transactions. */
  'accounts:read',
  /** Make payment links, confirm payments, add transactions. */
  'accounts:write',
  /**
   * Make Muvance Pay links. Everyone has it. Without accounts:read they see only the links they
   * made, not Accounts.
   */
  'payments:link',
  /** Make each company document. Owners and admins start with them; anyone's can be switched (see grants). */
  'documents:invoice',
  'documents:offer',
  'documents:appointment',
  'documents:contract',
] as const;
export type Permission = (typeof permissions)[number];

/** What each role may do. The API enforces this; the admin UI uses it to hide controls. */
export const rolePermissions: Record<Role, readonly Permission[]> = {
  owner: permissions,
  admin: permissions,
  member: ['leads:read', 'leads:write', 'payments:link'],
  accountant: ['leads:read', 'accounts:read', 'accounts:write', 'payments:link'],
  viewer: ['leads:read', 'payments:link'],
};

export const roleLabels: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
  accountant: 'Accountant',
  viewer: 'Viewer',
};

export const roleDescriptions: Record<Role, string> = {
  owner: 'Full access, including managing admins.',
  admin: 'Full access. Can manage members, accountants and viewers.',
  member: 'Can view and work leads, and make payment links. No deleting, exports or settings.',
  accountant:
    'Accounts: payment links, confirming payments and transactions. Can view leads but not change them.',
  viewer: 'Read-only access to leads. Can make payment links.',
};

export function can(role: Role, permission: Permission) {
  return rolePermissions[role].includes(permission);
}

/** Access an owner or admin can switch on or off for one person, whatever their role. */
export const grantablePermissions = [
  'documents:invoice',
  'documents:offer',
  'documents:appointment',
  'documents:contract',
] as const;
export type GrantablePermission = (typeof grantablePermissions)[number];

export const grantLabels: Record<GrantablePermission, string> = {
  'documents:invoice': 'Create invoice',
  'documents:offer': 'Create offer letter',
  'documents:appointment': 'Create appointment letter',
  'documents:contract': 'Create contract',
};

export const grantDescriptions: Record<GrantablePermission, string> = {
  'documents:invoice': 'Can make client invoices.',
  'documents:offer': 'Can make offer letters.',
  'documents:appointment': 'Can make appointment letters, with the CEO signature on them.',
  'documents:contract': 'Can make client contracts, with the CEO signature on them.',
};

/** Someone's role, and the access switched on or off for them alone. */
export type AccessHolder = {
  role: Role;
  grants?: readonly GrantablePermission[] | null;
  /** Switched off for them although their role has it. Never applies to owners. */
  revoked?: readonly GrantablePermission[] | null;
};

/** What this person may do: what their role allows, with anything switched on or off for them. */
export function userCan(user: AccessHolder, permission: Permission) {
  const has = (list?: readonly Permission[] | null) => (list ?? []).includes(permission);
  if (user.role === 'owner') return can(user.role, permission);
  if (has(user.revoked)) return false;
  return can(user.role, permission) || has(user.grants);
}

/** Every permission this person has. */
export const permissionsOf = (user: AccessHolder): Permission[] =>
  permissions.filter((p) => userCan(user, p));

/* ------------------------------------------------------------------ */
/* Muvance accounts: one sign-in for every app                         */
/* ------------------------------------------------------------------ */

export const muvanceApps = ['admin', 'mail', 'chat', 'meet'] as const;
export type MuvanceApp = (typeof muvanceApps)[number];
/** Which apps a Muvance account may use. */
export type AppAccess = Record<MuvanceApp, boolean>;

export const appLabels: Record<MuvanceApp, string> = {
  admin: 'Admin CRM',
  mail: 'Mail',
  chat: 'Chat',
  meet: 'Meet',
};

export const appDescriptions: Record<MuvanceApp, string> = {
  admin: 'Leads, meetings and the team (with the role below).',
  mail: 'Their own @muvance.com mailbox.',
  chat: 'Team and client conversations.',
  meet: 'Start and host video meetings.',
};

export const appAccessSchema = z.object({
  admin: z.boolean(),
  mail: z.boolean(),
  chat: z.boolean(),
  meet: z.boolean(),
});

/* ------------------------------------------------------------------ */
/* Pipeline                                                            */
/* ------------------------------------------------------------------ */

/**
 * Every lead starts with a discovery call. From there it follows one of two tracks:
 *
 * - Established business (already selling): discovery call, ad account access, a few days of
 *   test campaigns, a team review of the results, then the offer meeting. A yes is Onboarded.
 * - Early-stage business (new, or very low revenue): disqualified first to free the booked call
 *   slot, then called back. If it turns out to be established after all, it joins that track
 *   with a new call; if it is new, it is offered the paid Growth Guideline: payment (or pay
 *   after), an intake meeting, a few days to prepare, then the presentation.
 *
 * Lost is final for both tracks (a new booking on the website re-opens it).
 */
export const leadStages = [
  'discovery_booked',
  'disqualified',
  // Established track
  'discovery_done',
  'ad_access',
  'test_running',
  'team_review',
  'proposal_booked',
  'won',
  // Early-stage track (Growth Guideline)
  'guideline_offered',
  'intake_booked',
  'guideline_prep',
  'presentation_booked',
  'guideline_delivered',
  // Under 4 lac: the Growth Starter plan, handled apart from both tracks.
  'growth_starter',
  // Webfolio: the 10k website service, handled apart from both tracks.
  'website_lead',
  'lost',
] as const;
export type LeadStage = (typeof leadStages)[number];

export const leadStageLabels: Record<LeadStage, string> = {
  discovery_booked: 'Discovery booked',
  disqualified: 'To requalify',
  discovery_done: 'Discovery done',
  ad_access: 'Ad account access',
  test_running: 'Test campaign',
  team_review: 'Team review',
  proposal_booked: 'Offer meeting',
  won: 'Onboarded',
  guideline_offered: 'Guideline payment',
  intake_booked: 'Intake meeting',
  guideline_prep: 'Preparing guideline',
  presentation_booked: 'Presentation',
  guideline_delivered: 'Guideline delivered',
  growth_starter: 'Growth Starter',
  website_lead: '10k Website',
  lost: 'Lost',
};

export const leadTracks = ['established', 'early_stage'] as const;
export type LeadTrack = (typeof leadTracks)[number];

export const leadTrackLabels: Record<LeadTrack, string> = {
  established: 'Established business',
  early_stage: 'Early-stage business',
};

/** Stages that belong to one track; moving a lead there puts it on that track. */
export const establishedStages: readonly LeadStage[] = [
  'discovery_done',
  'ad_access',
  'test_running',
  'team_review',
  'proposal_booked',
  'won',
];
export const earlyStageStages: readonly LeadStage[] = [
  'guideline_offered',
  'intake_booked',
  'guideline_prep',
  'presentation_booked',
  'guideline_delivered',
];

export function trackOfStage(stage: LeadStage): LeadTrack | null {
  if (establishedStages.includes(stage)) return 'established';
  if (earlyStageStages.includes(stage)) return 'early_stage';
  return null;
}

/**
 * On the 10k Website list only, not among the main leads: they came from Webfolio and never
 * moved onto one of the two tracks.
 */
export const isWebsiteLead = (lead: { stage: LeadStage; source: string }) =>
  lead.stage === 'website_lead' ||
  (lead.source === 'webfolio' && ['won', 'lost'].includes(lead.stage));

/** Stages still in progress (not decided yet). Disqualified still needs a call back. */
export const openStages: readonly LeadStage[] = [
  'discovery_booked',
  'growth_starter',
  'website_lead',
  'disqualified',
  'discovery_done',
  'ad_access',
  'test_running',
  'team_review',
  'proposal_booked',
  'guideline_offered',
  'intake_booked',
  'guideline_prep',
  'presentation_booked',
];

/** Where the Disqualify button shows: before the lead is sorted into a track. */
export const disqualifiableStages: readonly LeadStage[] = ['discovery_booked', 'discovery_done'];

export const lostReasons = [
  'declined_offer',
  'no_show',
  'not_pitched',
  'no_potential',
  'not_interested',
  'too_small',
  'not_a_fit',
  'unreachable',
  'other',
] as const;
export type LostReason = (typeof lostReasons)[number];

export const lostReasonLabels: Record<LostReason, string> = {
  declined_offer: 'Said no to the offer',
  no_show: "Didn't show up",
  not_pitched: 'Team decided not to pitch',
  no_potential: 'Test showed no potential',
  not_interested: 'Not interested in the guideline',
  too_small: 'Business too small',
  not_a_fit: 'Not a good fit',
  unreachable: "Couldn't reach them",
  other: 'Other',
};

/* ------------------------------------------------------------------ */
/* Calls and follow-ups                                                */
/* ------------------------------------------------------------------ */

/** What happened when you called a lead. */
export const callOutcomes = [
  'connected',
  'no_answer',
  'call_back',
  'wrong_number',
  'other',
] as const;
export type CallOutcome = (typeof callOutcomes)[number];

export const callOutcomeLabels: Record<CallOutcome, string> = {
  connected: 'Talked to them',
  no_answer: 'Didn’t pick up',
  call_back: 'Busy, call later / reschedule',
  wrong_number: 'Wrong number',
  other: 'Other (see notes)',
};

/** Reasons a booked call didn't happen: every outcome but talking to them. */
export const missedCallReasons = callOutcomes.filter((o) => o !== 'connected');

/** Outcomes that count as a failed attempt to reach them. */
export const unansweredOutcomes: readonly CallOutcome[] = ['no_answer'];

/** After this many attempts in a row with no answer, suggest marking the lead as unreachable. */
export const UNREACHABLE_AFTER_ATTEMPTS = 4;

/** How a follow-up is done. */
/** What a follow-up (a task) is for: a call or message, or a step in the onboarding. */
export const followUpChannels = [
  'call',
  'whatsapp',
  'email',
  'meeting',
  'ad_access',
  'test_campaigns',
  'payment',
  'guideline',
  'other',
] as const;
export type FollowUpChannel = (typeof followUpChannels)[number];

export const followUpChannelLabels: Record<FollowUpChannel, string> = {
  call: 'Call them',
  whatsapp: 'Message on WhatsApp',
  email: 'Send an email',
  meeting: 'Attend the meeting',
  ad_access: 'Get ad account access',
  test_campaigns: 'Run the test campaigns',
  payment: 'Collect the payment',
  guideline: 'Prepare the guideline',
  other: 'Other (see note)',
};

/** The task a lead's stage usually calls for, to pre-fill "Assign". */
export function suggestedTask(stage: LeadStage, hasMeeting: boolean): FollowUpChannel {
  if (hasMeeting) return 'meeting';
  switch (stage) {
    case 'discovery_done':
    case 'ad_access':
      return 'ad_access';
    case 'test_running':
      return 'test_campaigns';
    case 'guideline_offered':
      return 'payment';
    case 'guideline_prep':
      return 'guideline';
    default:
      return 'call';
  }
}

export const followUpStatuses = ['open', 'done', 'cancelled'] as const;
export type FollowUpStatus = (typeof followUpStatuses)[number];

/**
 * growth: a Growth Starter meeting from Under 4 lac. It has its own calendar (it never blocks a
 * website booking, or the other way round) and a host, the teammate who handles it.
 * webfolio: a call about a 10k website, booked on webfolio.muvance.com. Its own calendar too.
 */
export const meetingTypes = [
  'discovery',
  'proposal',
  'intake',
  'presentation',
  'growth',
  'webfolio',
] as const;
export type MeetingType = (typeof meetingTypes)[number];

export const meetingTypeLabels: Record<MeetingType, string> = {
  discovery: 'Discovery call',
  proposal: 'Offer meeting',
  intake: 'Intake meeting',
  presentation: 'Guideline presentation',
  growth: 'Growth Starter meeting',
  webfolio: '10k Website call',
};

/** Short names for badges and cards. */
export const meetingTypeShortLabels: Record<MeetingType, string> = {
  discovery: 'Discovery',
  proposal: 'Offer',
  intake: 'Intake',
  presentation: 'Presentation',
  growth: 'Growth Starter',
  webfolio: '10k Website',
};

/**
 * main: website calls and the meetings that follow them. growth: Growth Starter meetings.
 * webfolio: calls about a 10k website.
 */
export const meetingCalendars = ['main', 'growth', 'webfolio'] as const;
export type MeetingCalendar = (typeof meetingCalendars)[number];
export const calendarOf = (type: MeetingType): MeetingCalendar =>
  type === 'growth' || type === 'webfolio' ? type : 'main';

/* ------------------------------------------------------------------ */
/* Growth Guideline (early-stage businesses)                           */
/* ------------------------------------------------------------------ */

/** Price of the Growth Guideline, in taka. */
export const GUIDELINE_PRICE = 2500;

/**
 * unpaid: nothing received yet. claimed: they sent money and gave a transaction id on the
 * checkout page, to be checked and confirmed. paid: confirmed. pay_later: agreed to pay after
 * the presentation (usually someone who left the checkout and was called back).
 */
export const guidelinePaymentStatuses = ['unpaid', 'claimed', 'paid', 'pay_later'] as const;
export type GuidelinePaymentStatus = (typeof guidelinePaymentStatuses)[number];

export const guidelinePaymentStatusLabels: Record<GuidelinePaymentStatus, string> = {
  unpaid: 'Not paid',
  claimed: 'Payment to check',
  paid: 'Paid',
  pay_later: 'Pays after presentation',
};

export const paymentMethods = ['bkash', 'nagad', 'bank', 'cash', 'other'] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  bkash: 'bKash',
  nagad: 'Nagad',
  bank: 'Bank transfer',
  cash: 'Cash',
  other: 'Other',
};

export const meetingStatuses = ['scheduled', 'completed', 'no_show', 'cancelled'] as const;
export type MeetingStatus = (typeof meetingStatuses)[number];

export const meetingStatusLabels: Record<MeetingStatus, string> = {
  scheduled: 'Scheduled',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

export const salesChannels = [
  'website',
  'facebook',
  'instagram',
  'marketplace',
  'whatsapp',
  'store',
  'other',
] as const;
export type SalesChannel = (typeof salesChannels)[number];

export const salesChannelLabels: Record<SalesChannel, string> = {
  website: 'Website',
  facebook: 'Facebook page',
  instagram: 'Instagram',
  marketplace: 'Daraz / marketplace',
  whatsapp: 'WhatsApp',
  store: 'Physical store',
  other: 'Other',
};

export const activityTypes = [
  'created',
  'note',
  'call',
  'stage_changed',
  'assigned',
  'updated',
  'meeting_booked',
  'meeting_updated',
  'follow_up',
] as const;
export type ActivityType = (typeof activityTypes)[number];

/* ------------------------------------------------------------------ */
/* Auth & team inputs                                                  */
/* ------------------------------------------------------------------ */

const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(200, 'That password is too long');

/** Letters, numbers, dots, dashes and underscores. Case is kept for display; sign-in ignores it. */
export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Use at least 3 characters')
  .max(30, 'Use at most 30 characters')
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, 'Use letters, numbers, dots, dashes or underscores');

/** Lower-cased form used for sign-in and the uniqueness check. */
export const usernameKey = (username: string) => username.trim().toLowerCase();

export const loginSchema = z.object({
  /** An email address or a username. */
  identifier: z
    .string()
    .trim()
    .min(1, 'Enter your email or username')
    .max(200)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Enter your password').max(200),
});

export const acceptInviteSchema = z.object({
  token: z.string().min(10),
  /** Required for new invites, ignored for password resets. */
  name: z.string().trim().min(1, 'Enter your name').max(100).optional(),
  password,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: password,
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100),
  /** null (or empty) removes the username; then you sign in with your email. */
  username: z.union([usernameSchema, z.literal('').transform(() => null), z.null()]).optional(),
});

export const inviteUserSchema = z.object({
  email: z.email('Enter a valid email').transform((e) => e.toLowerCase()),
  role: z.enum(roles),
});

/**
 * An admin adds someone: their username is also their address (alvi → alvi@muvance.com). With a
 * starting password they must replace it; without one, they get a link to choose their own.
 */
export const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Enter their name').max(100),
  username: usernameSchema,
  password: password.optional(),
  role: z.enum(roles),
  apps: appAccessSchema,
});

/** Gives an account without one a Muvance address (merging the mailbox's account if it has one). */
export const setAddressSchema = z.object({ username: usernameSchema });

/** A phone's push token, saved by the Android app. */
export const deviceTokenSchema = z.object({ token: z.string().min(20).max(4096) });

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter their name').max(100),
    role: z.enum(roles),
    status: z.enum(['active', 'disabled']),
    apps: appAccessSchema,
    /** All the documents this person can create; the rest are switched off, whatever their role. */
    grants: z.array(z.enum(grantablePermissions)).max(grantablePermissions.length),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

/* ------------------------------------------------------------------ */
/* Leads, activities, meetings                                         */
/* ------------------------------------------------------------------ */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Optional for leads you add yourself, but must be a real web address when filled in. */
const website = z
  .string()
  .trim()
  .max(200)
  .refine((v) => !v || isWebsite(v), WEBSITE_ERROR);

const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s\-().]{7,20}$/, 'Enter a valid phone number');
const money = z.number().nonnegative().max(1e13).nullable();

export const partnerStatuses = ['solo', 'partner'] as const;
export type PartnerStatus = (typeof partnerStatuses)[number];
export const partnerStatusLabels: Record<PartnerStatus, string> = {
  solo: 'Alone',
  partner: 'Has a partner',
};

/** Delivered sales per taka of ad spend, or null until both are known. */
export function calculateRoas(
  adSpend: number | null | undefined,
  delivered: number | null | undefined,
) {
  if (adSpend == null || delivered == null) return null;
  if (!Number.isFinite(adSpend) || !Number.isFinite(delivered) || adSpend <= 0 || delivered < 0) {
    return null;
  }
  return delivered / adSpend;
}

/** One product they sell, with what it costs them and what they sell it for (per unit, taka). */
export const productSchema = z.object({
  name: z.string().trim().max(120),
  purchasePrice: money,
  sellingPrice: money,
});

/** What you learn on the discovery call. Amounts are monthly, in taka. */
export const discoverySchema = z
  .object({
    businessType: z.string().trim().max(200),
    products: z.array(productSchema).max(30),
    /** What came up when discussing the products. */
    productNotes: z.string().trim().max(2000),
    monthlyRevenue: money,
    /** Where they want monthly revenue to be, and by when. */
    targetRevenue: money,
    targetMonths: z.union([z.literal(3), z.literal(6)]).nullable(),
    /** Who runs their ads now. */
    adsRunBy: z.string().trim().max(200),
    partnerStatus: z.enum(partnerStatuses).nullable(),
    /** Ad spend in the last 30 days. */
    monthlyAdSpend: money,
    /** Value of products delivered from that ad spend. ROAS is worked out from these two. */
    deliveredSales: money,
    /** How many parcels out of 10 get returned. */
    returnsPerTen: z.number().int().min(0).max(10).nullable(),
    /** Why they want an agency even though they're doing well. */
    whyAgency: z.string().trim().max(2000),
    averageOrderValue: money,
    channels: z.array(z.enum(salesChannels)).max(salesChannels.length),
    notes: z.string().trim().max(5000),
  })
  .partial();

/** What the team decides to offer. */
export const offerSchema = z
  .object({
    /** Monthly sales the client must reach before Muvance charges anything. */
    salesTarget: money,
    /** Muvance's share of sales, in percent. */
    commissionPercent: z.number().min(0).max(100).nullable(),
    /** Internal only; never shown to the client. */
    notes: z.string().trim().max(5000),
  })
  .partial();

/** Established track: the few days of test campaigns before the offer. */
export const trialSchema = z
  .object({
    /** Whether we have access to their ad account yet. */
    adAccess: z.boolean(),
    /** The day the test campaigns started (YYYY-MM-DD). */
    startDate: z.iso.date().nullable(),
    /** How many days the test is planned to run. */
    days: z.number().int().min(1).max(60).nullable(),
    /** Test budget in taka. */
    budget: money,
    /** What the test showed: spend, orders, cost per purchase, ROAS… */
    results: z.string().trim().max(5000),
  })
  .partial();

/** Recording a Growth Guideline payment (or agreeing they pay after the presentation). */
export const guidelinePaymentSchema = z.object({
  status: z.enum(guidelinePaymentStatuses),
  method: z.enum(paymentMethods).nullable().optional(),
  /** Transaction id, bank reference or a note. */
  reference: z.string().trim().max(200).optional(),
  amount: z.number().int().min(0).max(1_000_000).optional(),
});

export const createLeadSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(100),
  phone,
  businessName: optionalText(150),
  website: website.optional().transform((v) => (v ? v : undefined)),
  monthlySales: optionalText(100).transform((v) => (v ? withTaka(v) : undefined)),
  message: optionalText(2000),
  assigneeId: z.string().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
});

export const updateLeadSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    phone,
    businessName: z.string().trim().max(150),
    website,
    monthlySales: z.string().trim().max(100),
    message: z.string().trim().max(2000),
    stage: z.enum(leadStages),
    /** Required when moving a lead to Lost. */
    lostReason: z.enum(lostReasons),
    lostNote: z.string().trim().max(1000),
    /** Why a lead was disqualified (with stage: 'disqualified'); goes on the timeline. */
    disqualifyNote: z.string().trim().max(1000),
    /** Which track the lead is on, or null while it's not known yet. */
    track: z.enum(leadTracks).nullable(),
    assigneeId: z.string().nullable(),
    tags: z.array(z.string().trim().min(1).max(30)).max(20),
    discovery: discoverySchema,
    offer: offerSchema,
    trial: trialSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const bulkUpdateLeadsSchema = z.object({
  ids: z.array(z.string()).min(1).max(500),
  stage: z.enum(leadStages).optional(),
  lostReason: z.enum(lostReasons).optional(),
  assigneeId: z.string().nullable().optional(),
});

export const leadSorts = [
  '-createdAt',
  'createdAt',
  '-lastActivityAt',
  'name',
  '-revenue',
  '-decidedAt',
] as const;

export const leadListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  stage: z.enum(leadStages).optional(),
  /**
   * Leaves out Lost and Disqualified leads when no stage is chosen (the main Leads list; both
   * have their own tab).
   */
  excludeLost: z.enum(['true']).optional(),
  /** webfolio: only people who booked a call on webfolio.muvance.com (10k Website leads). */
  list: z.enum(['webfolio']).optional(),
  /** Only leads on this track. */
  track: z.enum(leadTracks).optional(),
  /** due: a follow-up is due now. none: open leads with no meeting and no follow-up planned. */
  nextStep: z.enum(['due', 'none']).optional(),
  /** A user id, "me" or "unassigned". */
  assignee: z.string().max(50).optional(),
  tag: z.string().trim().max(30).optional(),
  /** Booked (added) at or after this time. */
  from: z.iso.datetime().optional(),
  /** Booked (added) before this time. */
  to: z.iso.datetime().optional(),
  sort: z.enum(leadSorts).default('-createdAt'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

/** You set the time yourself (it doesn't need to match the website's booking hours). */
export const scheduleMeetingSchema = z.object({
  type: z.enum(meetingTypes),
  startsAt: z.iso.datetime(),
  durationMinutes: z.number().int().min(15).max(180).default(30),
  /** What to remember for the meeting; shown on it and on the timeline. */
  notes: z.string().trim().max(2000).optional(),
});

export const createFollowUpSchema = z.object({
  channel: z.enum(followUpChannels).default('call'),
  dueAt: z.iso.datetime(),
  note: z.string().trim().max(1000).default(''),
  /** Hand it to a teammate (they get an alert and become the lead's owner). Default: you. */
  assigneeId: z.string().max(40).optional(),
});

/** Done, cancelled, or moved to another time. */
export const updateFollowUpSchema = z
  .object({
    status: z.enum(followUpStatuses),
    dueAt: z.iso.datetime(),
    note: z.string().trim().max(1000),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const followUpListQuerySchema = z.object({
  /** open: everything still to do, oldest due first. done: recently finished. */
  status: z.enum(['open', 'done']).default('open'),
  /** Only yours. */
  mine: z.enum(['true']).optional(),
});

/**
 * A note, or a call with what happened. Logging a call can finish the follow-up it was for
 * (followUpId) and set the next one (followUp).
 */
export const createActivitySchema = z
  .object({
    type: z.enum(['note', 'call']),
    body: z.string().trim().max(5000).default(''),
    outcome: z.enum(callOutcomes).optional(),
    followUpId: z.string().max(40).optional(),
    followUp: createFollowUpSchema.optional(),
    /** A booked call that didn't happen: it's taken off the calendar and the slot freed. */
    meetingId: z.string().max(40).optional(),
  })
  .refine((v) => v.type === 'call' || v.body.length > 0, {
    message: 'Write something first',
    path: ['body'],
  })
  .refine((v) => v.type === 'note' || v.outcome || v.body.length > 0, {
    message: 'Pick what happened on the call',
    path: ['outcome'],
  })
  .refine((v) => v.outcome !== 'other' || v.body.length > 0, {
    message: 'Write what happened in the notes',
    path: ['body'],
  })
  .refine((v) => !v.meetingId || (v.type === 'call' && v.outcome && v.outcome !== 'connected'), {
    message: 'Pick why the call didn’t happen',
    path: ['outcome'],
  });

export const updateMeetingSchema = z.object({
  status: z.enum(meetingStatuses),
});

export const meetingListQuerySchema = z.object({
  range: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
  status: z.enum(meetingStatuses).optional(),
  /** Leave out for both. */
  calendar: z.enum(meetingCalendars).optional(),
});

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

/** A time of day in minutes after midnight (host time), on a 15-minute grid: 690 = 11:30 AM. */
const minuteOfDay = z.number().int().min(0).max(1425).multipleOf(15);

/** One weekday's booking hours: open or closed, and when the first and last calls start. */
export const weeklyDaySchema = z
  .object({
    open: z.boolean(),
    firstStart: minuteOfDay,
    lastStart: minuteOfDay,
  })
  .refine((d) => !d.open || d.lastStart >= d.firstStart, {
    message: 'The last call must start after the first',
    path: ['lastStart'],
  });

export const availabilitySettingsSchema = z.object({
  /** Exactly 7 entries, one per weekday: index 0 = Sunday … 6 = Saturday. */
  weekly: z
    .array(weeklyDaySchema)
    .length(7)
    .refine((week) => week.some((d) => d.open), 'Open at least one day'),
  slotIntervalMinutes: z.union([z.literal(30), z.literal(60)]),
  durationMinutes: z.number().int().min(15).max(120),
  daysAhead: z.number().int().min(1).max(90),
  minNoticeHours: z.number().int().min(0).max(72),
});

/**
 * Time nobody can book: one date or a range of dates, either whole days or the same window
 * on each of those days (e.g. 2:00–4:00 PM). Dates and times are in host time.
 */
export const blockedTimeInputSchema = z
  .object({
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    /** Both null for whole days. `to` is when the block ends (1440 = midnight). */
    from: minuteOfDay.nullable(),
    to: z.number().int().min(15).max(1440).multipleOf(15).nullable(),
    note: z.string().trim().max(200).default(''),
  })
  .refine((b) => b.endDate >= b.startDate, {
    message: 'The end date must be on or after the start date',
    path: ['endDate'],
  })
  .refine((b) => Date.parse(b.endDate) - Date.parse(b.startDate) <= 366 * 86_400_000, {
    message: 'Block at most a year at a time',
    path: ['endDate'],
  })
  .refine((b) => (b.from === null) === (b.to === null), {
    message: 'Pick both a start and an end time, or block the whole day',
    path: ['to'],
  })
  .refine((b) => b.from === null || b.to === null || b.to > b.from, {
    message: 'The end time must be after the start time',
    path: ['to'],
  });

export const blockedTimeSchema = z.object({
  id: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  from: z.number().nullable(),
  to: z.number().nullable(),
  note: z.string(),
  createdAt: z.string(),
});

/* ------------------------------------------------------------------ */
/* Inferred input types                                                */
/* ------------------------------------------------------------------ */

export type LoginInput = z.infer<typeof loginSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type InviteUserInput = z.infer<typeof inviteUserSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateLeadInput = z.input<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type BulkUpdateLeadsInput = z.infer<typeof bulkUpdateLeadsSchema>;
/** Leads list filters as sent by the admin (all optional; the API fills defaults). */
export type LeadListQuery = Partial<z.output<typeof leadListQuerySchema>>;
export type CreateActivityInput = z.input<typeof createActivitySchema>;
export type CreateFollowUpInput = z.input<typeof createFollowUpSchema>;
export type UpdateFollowUpInput = z.infer<typeof updateFollowUpSchema>;
export type FollowUpListQuery = z.input<typeof followUpListQuerySchema>;
export type ScheduleMeetingInput = z.input<typeof scheduleMeetingSchema>;
export type DiscoveryInput = z.infer<typeof discoverySchema>;
export type OfferInput = z.infer<typeof offerSchema>;
export type TrialInput = z.infer<typeof trialSchema>;
export type GuidelinePaymentInput = z.infer<typeof guidelinePaymentSchema>;
export type AvailabilitySettings = z.infer<typeof availabilitySettingsSchema>;
export type WeeklyDay = z.infer<typeof weeklyDaySchema>;
export type BlockedTimeInput = z.input<typeof blockedTimeInputSchema>;
export type BlockedTime = z.infer<typeof blockedTimeSchema>;

/* ------------------------------------------------------------------ */
/* API response shapes                                                 */
/* ------------------------------------------------------------------ */

export type UserStatus = 'active' | 'disabled';

export interface UserDto {
  id: string;
  name: string;
  /** Accounts created with a username may have no email. */
  email: string | null;
  username: string | null;
  /** Still on the starting password an admin set: nothing else works until it's replaced. */
  mustChangePassword: boolean;
  role: Role;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
  /** Their @muvance.com address (their Muvance account), or null for older accounts without one. */
  address: string | null;
  /** The apps they may use. */
  apps: AppAccess;
  /** The documents they can create, from their role or switched on for them. */
  grants: GrantablePermission[];
  /** Their mailbox's picture, if any. */
  avatarUrl: string | null;
}

export interface MeDto extends UserDto {
  permissions: Permission[];
}

/** A new account, and the link to share so they choose their password (when none was set). */
export interface CreateUserResultDto {
  user: UserDto;
  link: InviteLinkDto | null;
}

export interface InviteDto {
  id: string;
  email: string;
  role: Role;
  type: 'invite' | 'reset';
  expiresAt: string;
  createdAt: string;
  invitedBy: string | null;
}

export interface TeamDto {
  users: UserDto[];
  invites: InviteDto[];
}

export interface InviteLinkDto {
  url: string;
  expiresAt: string;
}

export interface InviteInfoDto {
  email: string;
  type: 'invite' | 'reset';
}

export interface UserRefDto {
  id: string;
  name: string;
}

export interface LeadDto {
  id: string;
  name: string;
  phone: string;
  businessName: string;
  website: string;
  monthlySales: string;
  message: string;
  stage: LeadStage;
  /** Established or early-stage, once known. */
  track: LeadTrack | null;
  lostReason: LostReason | null;
  lostNote: string;
  tags: string[];
  assignee: UserRefDto | null;
  source: 'website' | 'manual' | 'guideline' | 'webfolio';
  /** Set when they booked a call on webfolio.muvance.com. */
  webfolio: { reference: string; bookedAt: string } | null;
  discovery: DiscoveryDto;
  offer: OfferDto;
  trial: TrialDto;
  guideline: GuidelineDto;
  nextMeetingAt: string | null;
  nextMeetingType: MeetingType | null;
  /** When they were last disqualified (to be called back). */
  disqualifiedAt: string | null;
  /** When a call was booked for them from To requalify (they turned out to be established). */
  requalifiedAt: string | null;
  /** The earliest open follow-up. */
  nextFollowUpAt: string | null;
  /** Calls in a row with no answer since you last reached them. */
  callAttempts: number;
  lastCallOutcome: CallOutcome | null;
  /** When you last actually talked to them. */
  lastContactedAt: string | null;
  /** When the discovery call was first marked done, the proposal first booked, and the decision. */
  discoveryDoneAt: string | null;
  proposalAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
}

export interface ProductDto {
  name: string;
  purchasePrice: number | null;
  sellingPrice: number | null;
}

export interface DiscoveryDto {
  businessType: string;
  products: ProductDto[];
  productNotes: string;
  monthlyRevenue: number | null;
  targetRevenue: number | null;
  targetMonths: 3 | 6 | null;
  adsRunBy: string;
  partnerStatus: PartnerStatus | null;
  monthlyAdSpend: number | null;
  deliveredSales: number | null;
  returnsPerTen: number | null;
  whyAgency: string;
  averageOrderValue: number | null;
  channels: SalesChannel[];
  notes: string;
}

export interface OfferDto {
  salesTarget: number | null;
  commissionPercent: number | null;
  notes: string;
}

export interface TrialDto {
  adAccess: boolean;
  /** When ad account access was marked as received. */
  adAccessAt: string | null;
  startDate: string | null;
  days: number | null;
  budget: number | null;
  results: string;
}

export interface GuidelineDto {
  payment: GuidelinePaymentStatus;
  amount: number;
  method: PaymentMethod | null;
  /** Transaction id or bank reference. */
  reference: string;
  /** The number they sent money from, as given on the checkout page. */
  senderNumber: string;
  paidAt: string | null;
  /** When they last opened the checkout without finishing it (for calling them back). */
  checkoutStartedAt: string | null;
  deliveredAt: string | null;
}

export interface LeadListDto {
  items: LeadDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ActivityDto {
  id: string;
  leadId: string;
  type: ActivityType;
  body: string;
  /** Extra details, e.g. { from: 'new', to: 'contacted' } for stage changes. */
  meta: Record<string, string | null>;
  actor: UserRefDto | null;
  createdAt: string;
}

export interface MeetingDto {
  id: string;
  leadId: string;
  lead: {
    name: string;
    phone: string;
    businessName: string;
    stage: LeadStage;
    callAttempts: number;
  } | null;
  type: MeetingType;
  startsAt: string;
  endsAt: string;
  status: MeetingStatus;
  timeZone: string;
  /** Notes written when it was scheduled. */
  notes: string;
  /** Booked from To requalify. */
  fromRequalify: boolean;
  calendar: MeetingCalendar;
  /** Growth Starter meetings: the teammate handling it. */
  host: { id: string; name: string } | null;
  createdAt: string;
}

export interface FollowUpDto {
  id: string;
  leadId: string;
  lead: {
    name: string;
    phone: string;
    businessName: string;
    stage: LeadStage;
    track: LeadTrack | null;
    callAttempts: number;
  } | null;
  channel: FollowUpChannel;
  dueAt: string;
  note: string;
  status: FollowUpStatus;
  assignee: UserRefDto | null;
  /** Who set it: someone else means it was handed over. */
  createdBy: UserRefDto | null;
  createdAt: string;
  doneAt: string | null;
}

export interface LeadDetailDto {
  lead: LeadDto;
  meetings: MeetingDto[];
  activities: ActivityDto[];
  /** Open follow-ups, then the last few done. */
  followUps: FollowUpDto[];
}

export interface DashboardDto {
  totals: {
    leads: number;
    newThisWeek: number;
    upcomingMeetings: number;
    /** Leads waiting on the team's decision. */
    inReview: number;
    clients: number;
    /** Share of discovery calls people actually attended (null until there's data). */
    showUpRate: number | null;
    /** Share of completed discoveries that reached a proposal meeting. */
    proposalRate: number | null;
    /** Share of decided proposals that said yes. */
    closeRate: number | null;
    /** Average commission agreed with won clients. */
    avgCommission: number | null;
    /** Disqualified leads waiting for a call back. */
    toCallBack: number;
    /** Open follow-ups due now (overdue included). */
    followUpsDue: number;
    /** Open leads with no meeting and no follow-up planned. */
    noNextStep: number;
    /** Established businesses with test campaigns running. */
    testing: number;
    /** Guideline payments people say they sent, waiting to be checked. */
    paymentsToCheck: number;
    /** Guideline checkouts started but not paid. */
    abandonedCheckouts: number;
    /** Guidelines paid for (or delivered), all time. */
    guidelinesSold: number;
  };
  byStage: Record<LeadStage, number>;
  lostReasons: Record<LostReason, number>;
  upcoming: MeetingDto[];
  recentActivity: (ActivityDto & { leadName: string })[];
}

/** The admin's Checkouts page: Growth Guideline payments and checkouts to follow up. */
export interface CheckoutsDto {
  /** They say they paid on the checkout page: check the money arrived, then confirm. */
  toCheck: LeadDto[];
  /** Started the checkout but didn't pay: call them and book the intake without an advance. */
  abandoned: LeadDto[];
  /** Agreed to pay after the presentation. */
  payLater: LeadDto[];
}
