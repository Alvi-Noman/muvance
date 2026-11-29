import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// ---------- Auth (Better Auth's tables) ----------

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index('session_user_idx').on(t.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('account_user_idx').on(t.userId)],
);

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Workspace ----------

export const roleEnum = pgEnum('role', ['owner', 'strategist']);
export const weekDayEnum = pgEnum('week_day', ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']);

export const workspace = pgTable('workspace', {
  id: id(),
  name: text('name').notNull(),
  weekStartDay: weekDayEnum('week_start_day').notNull().default('SAT'),
  createdAt: createdAt(),
});

export const membership = pgTable(
  'membership',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull().default('strategist'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('membership_ws_user_uq').on(t.workspaceId, t.userId),
    index('membership_user_idx').on(t.userId),
  ],
);

export const invite = pgTable(
  'invite',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: roleEnum('role').notNull().default('strategist'),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('invite_ws_idx').on(t.workspaceId)],
);

// ---------- Clients & products ----------

export const client = pgTable(
  'client',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    notes: text('notes').notNull().default(''),
    createdAt: createdAt(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [index('client_ws_idx').on(t.workspaceId)],
);

export const businessTypeEnum = pgEnum('business_type', ['problem_solving', 'lifestyle']);
export const competitionEnum = pgEnum('competition_level', ['has_competition', 'no_competition']);

export const product = pgTable(
  'product',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    clientId: text('client_id')
      .notNull()
      .references(() => client.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    businessType: businessTypeEnum('business_type').notNull().default('problem_solving'),
    competitionLevel: competitionEnum('competition_level').notNull().default('has_competition'),
    priceOffer: text('price_offer').notNull().default(''),
    whatItDoes: text('what_it_does').notNull().default(''),
    whoBuys: text('who_buys').notNull().default(''),
    problems: jsonb('problems').$type<string[]>().notNull().default([]),
    benefits: jsonb('benefits').$type<string[]>().notNull().default([]),
    deliveryPayment: text('delivery_payment').notNull().default(''),
    cpaCapTk: integer('cpa_cap_tk'),
    provenResults: text('proven_results').notNull().default(''),
    realReviews: text('real_reviews').notNull().default(''),
    realComments: text('real_comments').notNull().default(''),
    callNotes: text('call_notes').notNull().default(''),
    objections: jsonb('objections').$type<string[]>().notNull().default([]),
    expertInfo: text('expert_info').notNull().default(''),
    returnPolicy: text('return_policy').notNull().default(''),
    comboDetails: text('combo_details').notNull().default(''),
    offerDeadline: text('offer_deadline').notNull().default(''),
    restockInfo: text('restock_info').notNull().default(''),
    milestone: text('milestone').notNull().default(''),
    links: text('links').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [index('product_ws_idx').on(t.workspaceId), index('product_client_idx').on(t.clientId)],
);

// ---------- AI runs ----------

export const runKindEnum = pgEnum('run_kind', [
  'angles',
  'dedupe',
  'base',
  'base_row',
  'intros',
  'variation',
]);

export const generationRun = pgTable(
  'generation_run',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    productId: text('product_id').references(() => product.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    kind: runKindEnum('kind').notNull(),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    input: jsonb('input').notNull(),
    output: jsonb('output'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }).notNull().default('0'),
    status: text('status').notNull().default('running'),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [
    index('run_ws_idx').on(t.workspaceId),
    index('run_user_created_idx').on(t.userId, t.createdAt),
  ],
);

// ---------- Angles ----------

export const angleSourceEnum = pgEnum('angle_source', ['generated', 'manual', 'considered']);
export const stageEnum = pgEnum('stage', ['TOF', 'MOF', 'BOF']);
export const angleStatusEnum = pgEnum('angle_status', [
  'idea',
  'in_graphic_test',
  'daily_winner',
  'lost',
  'in_video_test',
  'winning_hook',
  'video_lost',
  'archived',
]);

export const angle = pgTable(
  'angle',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    generationRunId: text('generation_run_id').references(() => generationRun.id, {
      onDelete: 'set null',
    }),
    source: angleSourceEnum('source').notNull(),
    name: text('name').notNull(),
    oneLiner: text('one_liner').notNull().default(''),
    stage: stageEnum('stage').notNull().default('TOF'),
    hookBn: text('hook_bn').notNull().default(''),
    subHeadlineBn: text('sub_headline_bn').notNull().default(''),
    visualIdea: text('visual_idea').notNull().default(''),
    proofElement: text('proof_element'),
    ctaBadge: text('cta_badge').notNull().default(''),
    whyItCouldWin: text('why_it_could_win').notNull().default(''),
    status: angleStatusEnum('status').notNull().default('idea'),
    /** The day the angle ran as a graphic (YYYY-MM-DD). */
    testDate: text('test_date'),
    spendTk: real('spend_tk'),
    purchases: integer('purchases'),
    ctr: real('ctr'),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('angle_ws_idx').on(t.workspaceId),
    index('angle_product_status_idx').on(t.productId, t.status),
    index('angle_product_created_idx').on(t.productId, t.createdAt),
  ],
);

// ---------- Bases ----------

export type ScriptRow = {
  part: string;
  spokenLineBn: string;
  onScreenText: string;
  broll: string;
};

export const base = pgTable(
  'base',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    isActive: boolean('is_active').notNull().default(false),
    baseRows: jsonb('base_rows').$type<ScriptRow[]>().notNull(),
    outroRows: jsonb('outro_rows').$type<ScriptRow[]>().notNull(),
    estDurationSec: integer('est_duration_sec').notNull().default(0),
    generationRunId: text('generation_run_id').references(() => generationRun.id, {
      onDelete: 'set null',
    }),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('base_ws_idx').on(t.workspaceId),
    uniqueIndex('base_product_version_uq').on(t.productId, t.version),
  ],
);

// ---------- Video tests ----------

export type Intro = {
  spokenIntroBn: string;
  onScreenText: string;
  first3SecVisual: string;
  deliveryNote: string;
  estDurationSec: number;
};

export const videoTestStatusEnum = pgEnum('video_test_status', ['draft', 'running', 'done']);

export const videoTest = pgTable(
  'video_test',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    /** First day of the week the hooks won (YYYY-MM-DD). */
    weekStart: text('week_start').notNull(),
    baseId: text('base_id')
      .notNull()
      .references(() => base.id, { onDelete: 'restrict' }),
    status: videoTestStatusEnum('status').notNull().default('draft'),
    runningSince: timestamp('running_since', { withTimezone: true }),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('video_test_ws_idx').on(t.workspaceId),
    index('video_test_product_idx').on(t.productId),
  ],
);

export const videoTestItem = pgTable(
  'video_test_item',
  {
    id: id(),
    videoTestId: text('video_test_id')
      .notNull()
      .references(() => videoTest.id, { onDelete: 'cascade' }),
    angleId: text('angle_id')
      .notNull()
      .references(() => angle.id, { onDelete: 'cascade' }),
    hookIndex: integer('hook_index').notNull(),
    intro: jsonb('intro').$type<Intro | null>(),
    adName: text('ad_name').notNull(),
    spendTk: real('spend_tk'),
    hookRatePct: real('hook_rate_pct'),
    purchases: integer('purchases'),
    isWinner: boolean('is_winner').notNull().default(false),
  },
  (t) => [index('video_test_item_test_idx').on(t.videoTestId)],
);

// ---------- Winning scripts & variations ----------

export type FullScript = {
  intro: ScriptRow[];
  base: ScriptRow[];
  outro: ScriptRow[];
  /** Free text, when the strategist pasted a script instead. */
  pasted?: string;
  angleName?: string;
  hookBn?: string;
};

export const winningScript = pgTable(
  'winning_script',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    videoTestItemId: text('video_test_item_id').references(() => videoTestItem.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    fullScript: jsonb('full_script').$type<FullScript>().notNull(),
    source: text('source', { enum: ['video_test', 'manual'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('winning_script_ws_idx').on(t.workspaceId),
    index('winning_script_product_idx').on(t.productId),
  ],
);

export type VariationRow = {
  time: string;
  speaker: string;
  spokenLineBn: string;
  onScreenText: string;
  shot: string;
};

export const scriptVariation = pgTable(
  'script_variation',
  {
    id: id(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspace.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => product.id, { onDelete: 'cascade' }),
    winningScriptId: text('winning_script_id')
      .notNull()
      .references(() => winningScript.id, { onDelete: 'cascade' }),
    formatId: integer('format_id').notNull(),
    extraInputs: jsonb('extra_inputs').$type<Record<string, string>>().notNull().default({}),
    castLocationProps: text('cast_location_props').notNull().default(''),
    rows: jsonb('rows').$type<VariationRow[]>().notNull(),
    estDurationSec: integer('est_duration_sec').notNull().default(0),
    constraints: text('constraints').notNull().default(''),
    version: integer('version').notNull().default(1),
    generationRunId: text('generation_run_id').references(() => generationRun.id, {
      onDelete: 'set null',
    }),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('variation_ws_idx').on(t.workspaceId),
    index('variation_script_idx').on(t.winningScriptId, t.formatId),
  ],
);
