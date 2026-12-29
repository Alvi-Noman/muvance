import { MongoClient, ObjectId, type Db } from 'mongodb';
import {
  establishedStages,
  lostReasonLabels,
  suggestAddressName,
  type LostReason,
} from '@muvance/shared';
import { env } from '@/config/env';
import { logger } from '@/lib/logger';
import type {
  AcademyCourseDoc,
  CounterDoc,
  PaymentDoc,
  PaymentSettingsDoc,
  AcademyFileDoc,
  AcademyNoteDoc,
  AcademyProgressDoc,
  ActivityDoc,
  FollowUpDoc,
  ApplicationDoc,
  CallRecordingDoc,
  ChatConfigDoc,
  ChatEmailAlertDoc,
  ChatLinkPreviewCacheDoc,
  ChatPushSubscriptionDoc,
  ChatSavedDoc,
  ChatFileDoc,
  ChatInviteDoc,
  ChatCallDoc,
  ChatCodeDoc,
  ChatMemberDoc,
  ChatMessageDoc,
  ChatSessionDoc,
  ChatSpaceDoc,
  ChatUserDoc,
  TodoBoardDoc,
  TodoItemDoc,
  TodoPushSubscriptionDoc,
  MailAccountDoc,
  MailAddressDoc,
  WebmailProfileDoc,
  WebmailSessionDoc,
  BlockedTimeDoc,
  DeviceDoc,
  InviteDoc,
  LeadDoc,
  MeetingDoc,
  MeetJoinRequestDoc,
  MeetRoomDoc,
  RecordingChunkDoc,
  RecordingDoc,
  SessionDoc,
  SettingsDoc,
  UnfinishedBookingDoc,
  UserDoc,
  MonitoringConfigDoc,
  WorkAlertDoc,
  WorkSegmentDoc,
} from './types';

let client: MongoClient | undefined;
let db: Db | undefined;
let memoryServer: { stop: () => Promise<boolean> } | undefined;

/** Connects to MongoDB (once) and makes sure indexes exist. */
export async function connectDb(uri = env.MONGODB_URI) {
  if (db) return db;

  let connectionUri = uri;
  if (uri === 'memory') {
    // Development convenience: a throwaway database that needs no install. Data is lost on restart.
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const server = await MongoMemoryServer.create();
    memoryServer = server;
    connectionUri = server.getUri();
    logger.warn('Using an in-memory MongoDB. Data will be lost when the API stops.');
  }

  client = new MongoClient(connectionUri, { serverSelectionTimeoutMS: 10_000 });
  await client.connect();
  db = client.db(env.MONGODB_DB);
  await ensureIndexes(db);
  logger.info({ db: env.MONGODB_DB }, 'Connected to MongoDB');
  return db;
}

export async function closeDb() {
  await client?.close();
  await memoryServer?.stop();
  client = undefined;
  db = undefined;
  memoryServer = undefined;
}

export function getDb() {
  if (!db) throw new Error('Database not connected. Call connectDb() first.');
  return db;
}

export async function pingDb() {
  await getDb().command({ ping: 1 });
}

/** Typed collection accessors. */
export const collections = {
  users: () => getDb().collection<UserDoc>('users'),
  sessions: () => getDb().collection<SessionDoc>('sessions'),
  devices: () => getDb().collection<DeviceDoc>('devices'),
  invites: () => getDb().collection<InviteDoc>('invites'),
  leads: () => getDb().collection<LeadDoc>('leads'),
  meetings: () => getDb().collection<MeetingDoc>('meetings'),
  activities: () => getDb().collection<ActivityDoc>('activities'),
  followUps: () => getDb().collection<FollowUpDoc>('followUps'),
  settings: () => getDb().collection<SettingsDoc>('settings'),
  blockedTimes: () => getDb().collection<BlockedTimeDoc>('blockedTimes'),
  recordings: () => getDb().collection<RecordingDoc>('recordings'),
  recordingChunks: () => getDb().collection<RecordingChunkDoc>('recordingChunks'),
  unfinishedBookings: () => getDb().collection<UnfinishedBookingDoc>('unfinishedBookings'),
  applications: () => getDb().collection<ApplicationDoc>('applications'),
  meetRooms: () => getDb().collection<MeetRoomDoc>('meetRooms'),
  meetJoinRequests: () => getDb().collection<MeetJoinRequestDoc>('meetJoinRequests'),
  callRecordings: () => getDb().collection<CallRecordingDoc>('callRecordings'),
  mailAccounts: () => getDb().collection<MailAccountDoc>('mailAccounts'),
  mailAddresses: () => getDb().collection<MailAddressDoc>('mailAddresses'),
  webmailSessions: () => getDb().collection<WebmailSessionDoc>('webmailSessions'),
  webmailProfiles: () => getDb().collection<WebmailProfileDoc>('webmailProfiles'),
  chatUsers: () => getDb().collection<ChatUserDoc>('chatUsers'),
  chatSessions: () => getDb().collection<ChatSessionDoc>('chatSessions'),
  chatInvites: () => getDb().collection<ChatInviteDoc>('chatInvites'),
  chatCodes: () => getDb().collection<ChatCodeDoc>('chatCodes'),
  chatCalls: () => getDb().collection<ChatCallDoc>('chatCalls'),
  chatSpaces: () => getDb().collection<ChatSpaceDoc>('chatSpaces'),
  chatMembers: () => getDb().collection<ChatMemberDoc>('chatMembers'),
  chatMessages: () => getDb().collection<ChatMessageDoc>('chatMessages'),
  chatFiles: () => getDb().collection<ChatFileDoc>('chatFiles'),
  chatEmailAlerts: () => getDb().collection<ChatEmailAlertDoc>('chatEmailAlerts'),
  chatSaved: () => getDb().collection<ChatSavedDoc>('chatSaved'),
  chatPushSubscriptions: () => getDb().collection<ChatPushSubscriptionDoc>('chatPushSubscriptions'),
  chatLinkPreviews: () => getDb().collection<ChatLinkPreviewCacheDoc>('chatLinkPreviews'),
  chatConfig: () => getDb().collection<ChatConfigDoc>('chatConfig'),
  todoBoards: () => getDb().collection<TodoBoardDoc>('todoBoards'),
  todoItems: () => getDb().collection<TodoItemDoc>('todoItems'),
  todoPushSubscriptions: () => getDb().collection<TodoPushSubscriptionDoc>('todoPushSubscriptions'),
  academyCourses: () => getDb().collection<AcademyCourseDoc>('academyCourses'),
  academyFiles: () => getDb().collection<AcademyFileDoc>('academyFiles'),
  academyProgress: () => getDb().collection<AcademyProgressDoc>('academyProgress'),
  academyNotes: () => getDb().collection<AcademyNoteDoc>('academyNotes'),
  workSegments: () => getDb().collection<WorkSegmentDoc>('workSegments'),
  workAlerts: () => getDb().collection<WorkAlertDoc>('workAlerts'),
  monitoringConfig: () => getDb().collection<MonitoringConfigDoc>('monitoringConfig'),
  payments: () => getDb().collection<PaymentDoc>('payments'),
  paymentSettings: () => getDb().collection<PaymentSettingsDoc>('paymentSettings'),
  counters: () => getDb().collection<CounterDoc>('counters'),
};

/** Brings data from earlier versions up to date. Safe to run on every start. */
export async function migrate(database: Db) {
  const leads = database.collection('leads');
  // Call outcomes merged into fewer, clearer ones.
  await leads.updateMany({ lastCallOutcome: 'busy' }, { $set: { lastCallOutcome: 'call_back' } });
  const renamed: Record<string, string> = {
    new: 'discovery_booked',
    contacted: 'discovery_done',
    qualified: 'team_review',
    proposal: 'proposal_booked',
  };
  for (const [from, to] of Object.entries(renamed)) {
    await leads.updateMany({ stage: from }, { $set: { stage: to } });
  }
  await leads.updateMany(
    { stage: 'lost', lostReason: { $exists: false } },
    { $set: { lostReason: 'other' } },
  );
  await database
    .collection('meetings')
    .updateMany({ type: { $exists: false } }, { $set: { type: 'discovery' } });
  // Two tracks (established / early-stage): leads already past the discovery call were all
  // established businesses; the rest aren't sorted yet.
  await leads.updateMany(
    { track: { $exists: false }, stage: { $in: [...establishedStages] } },
    { $set: { track: 'established' } },
  );
  await leads.updateMany({ track: { $exists: false } }, { $set: { track: null } });

  // Before the two tracks, "Disqualify" marked a lead as lost. Those leads are to be called
  // back, so they move to To requalify. Only leads lost before the tracks went live (Dec 8 2026):
  // ones lost since then were decided in the new flow and stay lost. Runs once in effect, as the
  // moved leads are no longer lost.
  const tracksLive = new Date('2026-12-08T08:00:00Z');
  const oldLost = await leads
    .find(
      {
        stage: 'lost',
        track: { $ne: 'established' },
        $or: [
          { decidedAt: { $lt: tracksLive } },
          { decidedAt: null, updatedAt: { $lt: tracksLive } },
        ],
      },
      { projection: { decidedAt: 1, updatedAt: 1, lostReason: 1, lostNote: 1 } },
    )
    .toArray();
  for (const lead of oldLost) {
    const lostAt = (lead.decidedAt as Date | null) ?? (lead.updatedAt as Date);
    await leads.updateOne(
      { _id: lead._id, stage: 'lost' },
      {
        $set: {
          stage: 'disqualified',
          track: null,
          disqualifiedAt: lostAt,
          lostReason: null,
          lostNote: '',
          decidedAt: null,
        },
      },
    );
    const reason = lostReasonLabels[lead.lostReason as LostReason] ?? 'no reason given';
    const note = lead.lostNote ? `, “${String(lead.lostNote)}”` : '';
    await database.collection('activities').insertOne({
      _id: new ObjectId(),
      leadId: lead._id,
      type: 'stage_changed',
      body: `Moved from Lost to To requalify, to be called back (was lost: ${reason}${note})`,
      meta: { from: 'lost', to: 'disqualified', reason: null },
      actorId: null,
      createdAt: new Date(),
    });
  }
  if (oldLost.length) logger.info({ count: oldLost.length }, 'Old lost leads moved to requalify');

  // Discovery: "Main products" text became a product list with prices; margin was dropped
  // (it's worked out per product from the purchasing and selling price instead).
  const textProducts = await leads
    .find({ 'discovery.products': { $type: 'string' } }, { projection: { discovery: 1 } })
    .toArray();
  for (const lead of textProducts) {
    const name = String(lead.discovery.products).trim();
    await leads.updateOne(
      { _id: lead._id },
      {
        $set: {
          'discovery.products': name ? [{ name, purchasePrice: null, sellingPrice: null }] : [],
        },
      },
    );
  }
  await leads.updateMany(
    { 'discovery.marginPercent': { $exists: true } },
    { $unset: { 'discovery.marginPercent': '' } },
  );
  // ROAS is now calculated from ad spend and delivered sales, not typed in.
  await leads.updateMany(
    { 'discovery.roas': { $exists: true } },
    { $unset: { 'discovery.roas': '' } },
  );

  // Booking hours: one set of hours for all working days became separate hours per weekday.
  const settings = database.collection<{ _id: string; availability: object }>('settings');
  const oldHours = await settings.findOne({
    _id: 'booking',
    'availability.workingDays': { $exists: true },
  });
  if (oldHours) {
    const { workingDays, firstStartHour, lastStartHour, ...rest } = oldHours.availability as {
      workingDays: number[];
      firstStartHour: number;
      lastStartHour: number;
    };
    const weekly = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      open: workingDays.includes(day),
      firstStart: firstStartHour * 60,
      lastStart: lastStartHour * 60,
    }));
    await settings.updateOne({ _id: 'booking' }, { $set: { availability: { ...rest, weekly } } });
  }

  // Mail: each mailbox's extra addresses (aliases) became shared addresses of their own.
  const withAliases = await database
    .collection('mailAccounts')
    .find({ aliases: { $exists: true } })
    .toArray();
  for (const account of withAliases) {
    for (const localPart of (account.aliases as string[] | undefined) ?? []) {
      const domain = String(account.address).split('@')[1];
      await database.collection('mailAddresses').updateOne(
        { localPart },
        {
          $setOnInsert: {
            localPart,
            address: `${localPart}@${domain}`,
            displayName: suggestAddressName(localPart),
            createdAt: new Date(),
          },
          $addToSet: { ownerIds: account._id },
          $set: { updatedAt: new Date() },
        },
        { upsert: true },
      );
    }
    await database
      .collection('mailAccounts')
      .updateOne({ _id: account._id }, { $unset: { aliases: '' } });
  }
  if (
    await database
      .collection('mailAccounts')
      .indexExists('aliases_1')
      .catch(() => false)
  ) {
    await database.collection('mailAccounts').dropIndex('aliases_1');
  }

  // Usernames: the old full unique index on email is replaced by a partial one.
  const users = database.collection('users');
  await users.updateMany(
    { username: { $exists: false } },
    { $set: { username: null, usernameKey: null } },
  );
  if (await users.indexExists('email_1').catch(() => false)) await users.dropIndex('email_1');

  // One call per slot is now per calendar: Growth Starter meetings don't block website times.
  const meetings = database.collection('meetings');
  if (await meetings.indexExists('one_call_per_slot').catch(() => false)) {
    await meetings.dropIndex('one_call_per_slot');
  }
  // Growth Starter meetings booked from Under 4 lac before they had their own type and
  // calendar (2026-12-26): move them, and their leads, over.
  const early = await database
    .collection('unfinishedBookings')
    .find({ 'growth.meetingId': { $type: 'objectId' } }, { projection: { growth: 1, leadId: 1 } })
    .toArray();
  for (const entry of early) {
    await meetings.updateOne(
      { _id: entry.growth.meetingId, type: 'discovery' },
      { $set: { type: 'growth', calendar: 'growth' } },
    );
    if (entry.leadId) {
      await database.collection('leads').updateOne(
        {
          _id: entry.leadId,
          nextMeetingType: 'discovery',
          nextMeetingAt: entry.growth.meetingAt,
        },
        { $set: { nextMeetingType: 'growth' } },
      );
    }
  }
  await database
    .collection('leads')
    .updateMany(
      { tags: 'Growth Starter', stage: 'discovery_booked' },
      { $set: { stage: 'growth_starter' } },
    );
}

async function ensureIndexes(database: Db) {
  await migrate(database);
  await Promise.all([
    // Partial, so several username-only accounts (email: null) can exist.
    database.collection('users').createIndex(
      { email: 1 },
      {
        unique: true,
        partialFilterExpression: { email: { $type: 'string' } },
        name: 'email_unique',
      },
    ),
    database.collection('users').createIndex(
      { usernameKey: 1 },
      {
        unique: true,
        partialFilterExpression: { usernameKey: { $type: 'string' } },
        name: 'username_unique',
      },
    ),
    database.collection('devices').createIndex({ token: 1 }, { unique: true }),
    database.collection('workSegments').createIndex({ userId: 1, clientId: 1 }, { unique: true }),
    database.collection('workSegments').createIndex({ day: 1, userId: 1, start: 1 }),
    database.collection('workSegments').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('workAlerts').createIndex({ userId: 1, key: 1 }, { unique: true }),
    database.collection('workAlerts').createIndex({ at: -1 }),
    database.collection('workAlerts').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('devices').createIndex({ userId: 1 }),
    database.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true }),
    // MongoDB deletes expired sessions and invites automatically.
    database.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('sessions').createIndex({ userId: 1 }),
    database.collection('invites').createIndex({ tokenHash: 1 }, { unique: true }),
    database.collection('invites').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('leads').createIndex({ phoneKey: 1 }),
    database.collection('leads').createIndex({ 'guideline.payment': 1, stage: 1 }),
    database.collection('leads').createIndex({ nextFollowUpAt: 1 }),
    database.collection('followUps').createIndex({ status: 1, dueAt: 1 }),
    database.collection('followUps').createIndex({ leadId: 1, status: 1 }),
    database.collection('blockedTimes').createIndex({ endDate: 1 }),
    database.collection('recordings').createIndex({ startedAt: -1 }),
    database.collection('recordings').createIndex({ visitorId: 1 }),
    database.collection('recordings').createIndex({ leadId: 1 }),
    database.collection('recordings').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('recordingChunks').createIndex({ recordingId: 1, seq: 1 }),
    database.collection('unfinishedBookings').createIndex({ status: 1, updatedAt: -1 }),
    database.collection('unfinishedBookings').createIndex({ phoneKey: 1 }),
    database.collection('applications').createIndex({ createdAt: -1 }),
    database.collection('payments').createIndex({ token: 1 }, { unique: true }),
    database.collection('payments').createIndex({ number: 1 }, { unique: true }),
    database.collection('payments').createIndex({ date: -1 }),
    database.collection('payments').createIndex({ leadId: 1 }),
    database.collection('payments').createIndex({ phoneKey: 1 }),
    database.collection('meetRooms').createIndex({ code: 1 }, { unique: true }),
    database.collection('meetRooms').createIndex({ createdBy: 1, createdAt: -1 }),
    database.collection('meetJoinRequests').createIndex({ code: 1, status: 1 }),
    database.collection('callRecordings').createIndex({ startedAt: -1 }),
    database.collection('callRecordings').createIndex({ egressId: 1 }, { unique: true }),
    database.collection('callRecordings').createIndex({ code: 1, status: 1 }),
    database.collection('mailAccounts').createIndex({ localPart: 1 }, { unique: true }),
    database.collection('mailAddresses').createIndex({ localPart: 1 }, { unique: true }),
    database.collection('mailAddresses').createIndex({ ownerIds: 1 }),
    database.collection('webmailSessions').createIndex({ tokenHash: 1 }, { unique: true }),
    database.collection('webmailSessions').createIndex({ address: 1 }),
    database.collection('webmailSessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database
      .collection('meetJoinRequests')
      .createIndex({ createdAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 }),
    // Muvance Chat
    database.collection('chatUsers').createIndex({ email: 1 }, { unique: true }),
    database.collection('chatSessions').createIndex({ tokenHash: 1 }, { unique: true }),
    database.collection('chatSessions').createIndex({ userId: 1 }),
    database.collection('chatSessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('chatInvites').createIndex({ tokenHash: 1 }, { unique: true }),
    database.collection('chatInvites').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('chatCodes').createIndex({ email: 1 }),
    database.collection('chatCodes').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    // One call at a time per conversation.
    database
      .collection('chatCalls')
      .createIndex(
        { spaceId: 1 },
        { unique: true, partialFilterExpression: { endedAt: null }, name: 'one_live_call' },
      ),
    database.collection('chatCalls').createIndex({ endedAt: 1, startedAt: 1 }),
    database
      .collection('chatSpaces')
      .createIndex(
        { dmKey: 1 },
        { unique: true, partialFilterExpression: { dmKey: { $type: 'string' } }, name: 'one_dm' },
      ),
    database.collection('chatMembers').createIndex({ spaceId: 1, userId: 1 }, { unique: true }),
    database.collection('chatMembers').createIndex({ userId: 1 }),
    database.collection('chatMessages').createIndex({ spaceId: 1, threadId: 1, createdAt: -1 }),
    database.collection('chatMessages').createIndex({ spaceId: 1, createdAt: -1 }),
    database.collection('chatMessages').createIndex({ threadId: 1, createdAt: 1 }),
    database.collection('chatFiles').createIndex({ messageId: 1, createdAt: 1 }),
    database.collection('chatFiles').createIndex({ spaceId: 1 }),
    database.collection('chatEmailAlerts').createIndex({ dueAt: 1 }),
    database.collection('chatSaved').createIndex({ userId: 1, messageId: 1 }, { unique: true }),
    database.collection('chatSaved').createIndex({ messageId: 1 }),
    database.collection('chatPushSubscriptions').createIndex({ endpoint: 1 }, { unique: true }),
    database.collection('chatPushSubscriptions').createIndex({ userId: 1 }),
    database.collection('todoBoards').createIndex({ ownerId: 1, rev: 1 }),
    database.collection('todoBoards').createIndex({ rev: 1 }),
    database.collection('todoItems').createIndex({ ownerId: 1, rev: 1 }),
    database.collection('todoItems').createIndex({ rev: 1 }),
    database.collection('todoItems').createIndex({ dueAt: 1, done: 1 }),
    database.collection('todoItems').createIndex({ ownerId: 1, doneAt: 1 }),
    database.collection('todoItems').createIndex({ ownerId: 1, doneLog: 1 }),
    database.collection('todoPushSubscriptions').createIndex({ endpoint: 1 }, { unique: true }),
    database.collection('todoPushSubscriptions').createIndex({ userId: 1 }),
    database.collection('academyCourses').createIndex({ status: 1, publishedAt: -1 }),
    database.collection('academyCourses').createIndex({ fileIds: 1 }),
    database.collection('academyFiles').createIndex({ createdAt: 1 }),
    database
      .collection('academyProgress')
      .createIndex({ userId: 1, courseId: 1, lessonId: 1 }, { unique: true }),
    database.collection('academyProgress').createIndex({ courseId: 1 }),
    database.collection('academyNotes').createIndex({ userId: 1, courseId: 1 }),
    database.collection('academyNotes').createIndex({ courseId: 1 }),
    database
      .collection('chatLinkPreviews')
      .createIndex({ fetchedAt: 1 }, { expireAfterSeconds: 7 * 86_400 }),
    database.collection('chatMessages').createIndex({ spaceId: 1, pinnedAt: -1 }),
    database.collection('recordingChunks').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('leads').createIndex({ stage: 1, createdAt: -1 }),
    database.collection('leads').createIndex({ assigneeId: 1 }),
    database.collection('leads').createIndex({ followUpAt: 1 }),
    // Only one *scheduled* call per time slot on each calendar: this is what makes
    // double-booking impossible. Website calls have no calendar field (null); Growth Starter
    // meetings have 'growth', and calls booked on Webfolio 'webfolio'.
    database.collection('meetings').createIndex(
      { calendar: 1, startsAt: 1 },
      {
        unique: true,
        partialFilterExpression: { status: 'scheduled' },
        name: 'one_call_per_slot_per_calendar',
      },
    ),
    database.collection('meetings').createIndex({ leadId: 1, startsAt: -1 }),
    database.collection('activities').createIndex({ leadId: 1, createdAt: -1 }),
    database.collection('activities').createIndex({ createdAt: -1 }),
    database.collection('activities').createIndex({ actorId: 1, createdAt: -1 }),
  ]);
}

/** True for MongoDB duplicate-key errors (unique index violations). */
export function isDuplicateKeyError(error: unknown) {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}
