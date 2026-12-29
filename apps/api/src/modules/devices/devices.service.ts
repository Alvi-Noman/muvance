import { ObjectId } from 'mongodb';
import { can } from '@muvance/shared';
import { hostTimeZone } from '@/config/booking';
import { env } from '@/config/env';
import { collections } from '@/db/client';
import type { UserDoc } from '@/db/types';
import { logger } from '@/lib/logger';

/** FCM errors that mean a phone token is dead (app removed, data cleared). */
const DEAD_TOKEN_ERRORS = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/**
 * kind: 'follow_up' for reminders, 'assignment' when a teammate hands you a task (its own sound),
 * 'growth' for someone under 4 lac who wants the Growth Starter plan (its own sound; leadId is
 * then their unfinished booking's id); missing for new leads (which get a Requalify button).
 */
type PushMessage = {
  leadId: string;
  title: string;
  body: string;
  kind?: 'follow_up' | 'assignment' | 'growth';
};

let messaging: Promise<import('firebase-admin/messaging').Messaging | null> | undefined;

function firebase() {
  messaging ??= (async () => {
    if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
    const { cert, initializeApp } = await import('firebase-admin/app');
    const { getMessaging } = await import('firebase-admin/messaging');
    const account = JSON.parse(
      Buffer.from(env.FIREBASE_SERVICE_ACCOUNT, 'base64').toString(),
    ) as object;
    return getMessaging(initializeApp({ credential: cert(account) }));
  })();
  return messaging;
}

/** Sends to phones and returns the tokens that no longer exist. Replaced in tests. */
export const pushSender = {
  async send(tokens: string[], message: PushMessage): Promise<string[]> {
    const client = await firebase();
    if (!client) return [];
    // Data only: the app builds the notification itself, because Firebase's can't have buttons.
    const { responses } = await client.sendEachForMulticast({
      tokens,
      // Firebase only takes strings: leave out fields that aren't set.
      data: Object.fromEntries(Object.entries(message).filter(([, v]) => v !== undefined)),
      android: { priority: 'high' },
    });
    return tokens.filter((_, i) => {
      const code = responses[i]?.error?.code;
      return code !== undefined && DEAD_TOKEN_ERRORS.has(code);
    });
  },
};

/** The call's date and time, in the team's time zone: "Mon, Nov 9, 1:00 PM". */
const callTime = new Intl.DateTimeFormat('en-US', {
  timeZone: hostTimeZone.name,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** Sends to the phones of every active teammate who can see leads. Never throws. */
async function notifyLeadTeam(message: PushMessage) {
  try {
    const users = await collections
      .users()
      .find({ status: 'active' }, { projection: { role: 1 } })
      .toArray();
    const userIds = users.filter((u) => can(u.role, 'leads:read')).map((u) => u._id);
    const devices = await collections
      .devices()
      .find({ userId: { $in: userIds } }, { projection: { token: 1 } })
      .toArray();
    if (!devices.length) return;
    const dead = await pushSender.send(
      devices.map((d) => d.token),
      message,
    );
    if (dead.length) await collections.devices().deleteMany({ token: { $in: dead } });
  } catch (error) {
    logger.error({ err: error, leadId: message.leadId }, 'Could not send the lead notification');
  }
}

export const devicesService = {
  /** One phone belongs to whoever signed in on it last. */
  async register(user: UserDoc, token: string) {
    const now = new Date();
    await collections.devices().updateOne(
      { token },
      {
        $set: { userId: user._id, updatedAt: now },
        $setOnInsert: { _id: new ObjectId(), createdAt: now },
      },
      { upsert: true },
    );
  },

  async unregister(user: UserDoc, token: string) {
    await collections.devices().deleteOne({ token, userId: user._id });
  },

  /** Alerts every active teammate who can see leads. Never throws: a booking must not depend on it. */
  async notifyNewLead(lead: {
    id: string;
    website: string;
    monthlySales: string;
    startsAt: Date;
  }): Promise<void> {
    await notifyLeadTeam({
      leadId: lead.id,
      title: 'New lead',
      body: `${lead.website} · ${lead.monthlySales} · ${callTime.format(lead.startsAt)}`,
    });
  },

  /** Someone booked a call about a 10k website on Webfolio. Never throws. */
  async notifyWebsiteLead(lead: {
    id: string;
    name: string;
    businessName: string;
    startsAt: Date;
  }): Promise<void> {
    await notifyLeadTeam({
      leadId: lead.id,
      title: 'New 10k Website lead',
      body: `${lead.name} · ${lead.businessName} · ${callTime.format(lead.startsAt)}`,
    });
  },

  /** Someone under 4 lac pressed "I want the service" on the Growth Starter offer. Never throws. */
  async notifyGrowthLead(entry: {
    id: string;
    name: string;
    businessName: string;
    monthlySales: string;
  }): Promise<void> {
    await notifyLeadTeam({
      leadId: entry.id,
      kind: 'growth',
      title: 'Wants Growth Starter',
      body: [entry.name, entry.businessName, entry.monthlySales].filter(Boolean).join(' · '),
    });
  },
};
