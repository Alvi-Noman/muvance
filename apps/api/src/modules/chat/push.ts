import { ObjectId } from 'mongodb';
import webpush from 'web-push';
import { env } from '@/config/env';
import { collections } from '@/db/client';
import type { ChatCallDoc, ChatMessageDoc, ChatSpaceDoc, ChatUserDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { describeAttachment, dndOn, plainText } from './chat.service';

/**
 * Push notifications for new messages, to browsers and the Android app (standard Web Push, so
 * no outside account is needed). The keys are made once and kept in the database.
 */

export interface ChatPushPayload {
  title: string;
  body: string;
  spaceId: string;
  messageId?: string;
  /** A call ringing (the phone rings until it's answered), or the "missed call" it turns into. */
  kind?: 'message' | 'call' | 'call-over' | 'call-stop';
  callId?: string;
  /** Notifications for one conversation replace each other. */
  tag: string;
  icon: string | null;
}

let keys: Promise<{ publicKey: string; privateKey: string }> | undefined;

export function vapidKeys() {
  keys ??= (async () => {
    const generated = webpush.generateVAPIDKeys();
    await collections.chatConfig().updateOne(
      { _id: 'vapid' },
      {
        $setOnInsert: {
          value: { publicKey: generated.publicKey, privateKey: generated.privateKey },
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );
    const doc = await collections.chatConfig().findOne({ _id: 'vapid' });
    return doc!.value as { publicKey: string; privateKey: string };
  })().catch((error: unknown) => {
    keys = undefined;
    throw error;
  });
  return keys;
}

/** Sends one push; replaced in tests. Returns false when the subscription is gone for good. */
export const pushTransport = {
  async send(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: ChatPushPayload,
  ): Promise<boolean> {
    const vapid = await vapidKeys();
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: 86_400,
        urgency: 'high',
        // A newer push with the same topic replaces one not yet delivered: one per conversation
        // for messages, one per call for calls (so a new call's ring is never dropped).
        topic: (payload.callId ?? payload.tag).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32),
        vapidDetails: {
          subject: `mailto:no-reply@${env.MAIL_DOMAIN}`,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
        },
      });
      return true;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return false;
      logger.warn({ err: error, status }, 'Chat push failed');
      return true;
    }
  },
};

async function sendAll(userIds: ObjectId[], payload: ChatPushPayload) {
  if (!userIds.length) return;
  const subs = await collections
    .chatPushSubscriptions()
    .find({ userId: { $in: userIds } })
    .toArray();
  if (!subs.length) return;
  const results = await Promise.all(subs.map((s) => pushTransport.send(s, payload)));
  const gone = subs.filter((_, i) => !results[i]).map((s) => s._id);
  if (gone.length) await collections.chatPushSubscriptions().deleteMany({ _id: { $in: gone } });
}

/** Who a call rings: everyone else in the conversation, except people on do-not-disturb and
 * (in a group) people who muted it. */
async function ringTargets(call: ChatCallDoc, space: ChatSpaceDoc) {
  const members = await collections
    .chatMembers()
    .find({ spaceId: space._id, userId: { $ne: call.startedBy } })
    .toArray();
  const users = await collections
    .chatUsers()
    .find(
      { _id: { $in: members.map((m) => m.userId) }, status: { $ne: 'removed' } },
      { projection: { dndUntil: 1 } },
    )
    .toArray();
  return users
    .filter((u) => !dndOn(u))
    .filter((u) => space.kind === 'dm' || !members.find((m) => m.userId.equals(u._id))?.muted)
    .map((u) => u._id);
}

/** One notification per call: ringing, then "missed" or "answered" replace it. */
export const callTag = (call: ChatCallDoc) =>
  `call:${call.spaceId.toHexString()}:${call._id.toHexString()}`;

function callPayload(call: ChatCallDoc, space: ChatSpaceDoc, caller: ChatUserDoc) {
  const kind = call.video ? 'video call' : 'voice call';
  return {
    spaceId: space._id.toHexString(),
    callId: call._id.toHexString(),
    // The Android app reads the conversation and call from this to answer straight into it.
    tag: callTag(call),
    icon:
      caller.teamAvatarAt || caller.avatar ? `/api/chat/avatars/${caller._id.toHexString()}` : null,
    kind,
    where: space.kind === 'space' ? ` in ${space.name}` : '',
  };
}

export const chatPush = {
  async publicKey() {
    try {
      return (await vapidKeys()).publicKey;
    } catch {
      return null;
    }
  },

  async subscribe(
    userId: ObjectId,
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  ) {
    const now = new Date();
    // One device belongs to whoever signed in on it last.
    await collections.chatPushSubscriptions().updateOne(
      { endpoint: sub.endpoint },
      {
        $set: { userId, keys: sub.keys, updatedAt: now },
        $setOnInsert: { _id: new ObjectId(), createdAt: now },
      },
      { upsert: true },
    );
  },

  async unsubscribe(userId: ObjectId, endpoint: string) {
    await collections.chatPushSubscriptions().deleteOne({ endpoint, userId });
  },

  /** Rings everyone a call is for, on every device they turned notifications on for. */
  async ring(call: ChatCallDoc, space: ChatSpaceDoc, caller: ChatUserDoc) {
    try {
      const p = callPayload(call, space, caller);
      await sendAll(await ringTargets(call, space), {
        kind: 'call',
        title: `Incoming ${p.kind}`,
        body: `${caller.name}${p.where}`,
        spaceId: p.spaceId,
        callId: p.callId,
        tag: p.tag,
        icon: p.icon,
      });
    } catch (error) {
      logger.error({ err: error }, 'Could not ring a chat call');
    }
  },

  /**
   * You answered or declined on one device: the others stop ringing (a quiet notification
   * replaces the ringing one; the Android app just removes it).
   */
  async callStop(
    call: ChatCallDoc,
    space: ChatSpaceDoc,
    userId: ObjectId,
    how: 'answered' | 'declined',
  ) {
    try {
      await sendAll([userId], {
        kind: 'call-stop',
        title: how === 'answered' ? 'Call answered' : 'Call declined',
        body: space.kind === 'space' ? space.name : '',
        spaceId: space._id.toHexString(),
        callId: call._id.toHexString(),
        tag: callTag(call),
        icon: null,
      });
    } catch (error) {
      logger.error({ err: error }, 'Could not stop a call ringing');
    }
  },

  /** A call nobody picked up: the ringing notification becomes "Missed call". */
  async callOver(call: ChatCallDoc, space: ChatSpaceDoc, caller: ChatUserDoc) {
    try {
      const p = callPayload(call, space, caller);
      const answered = new Set(
        [...call.joinedIds, ...call.declinedIds].map((id) => id.toHexString()),
      );
      const missed = (await ringTargets(call, space)).filter(
        (id) => !answered.has(id.toHexString()),
      );
      await sendAll(missed, {
        kind: 'call-over',
        title: `Missed ${p.kind}`,
        body: `${caller.name}${p.where}`,
        spaceId: p.spaceId,
        callId: p.callId,
        tag: p.tag,
        icon: p.icon,
      });
    } catch (error) {
      logger.error({ err: error }, 'Could not send a missed call notification');
    }
  },

  /**
   * Tells the people in a conversation about a new message, on every device they turned
   * notifications on for. Skips the author, people who paused notifications, and muted
   * conversations unless they were mentioned. Never throws.
   */
  async notify(message: ChatMessageDoc, space: ChatSpaceDoc, author: ChatUserDoc) {
    try {
      const members = await collections
        .chatMembers()
        .find({ spaceId: space._id, userId: { $ne: author._id } })
        .toArray();
      if (!members.length) return;
      const users = await collections
        .chatUsers()
        .find(
          { _id: { $in: members.map((m) => m.userId) }, status: { $ne: 'removed' } },
          { projection: { dndUntil: 1 } },
        )
        .toArray();
      const mentionsAll = message.mentions.includes('all');
      const targets = users.filter((u) => {
        if (dndOn(u)) return false;
        const member = members.find((m) => m.userId.equals(u._id));
        if (!member?.muted) return true;
        return mentionsAll || message.mentions.includes(u._id.toHexString());
      });
      if (!targets.length) return;
      const subs = await collections
        .chatPushSubscriptions()
        .find({ userId: { $in: targets.map((u) => u._id) } })
        .toArray();
      if (!subs.length) return;

      const people = await collections
        .chatUsers()
        .find({ _id: { $in: members.map((m) => m.userId) } }, { projection: { name: 1 } })
        .toArray();
      const names = new Map(people.map((p) => [p._id.toHexString(), p.name]));
      names.set(author._id.toHexString(), author.name);
      const text =
        plainText(message.text, names) ||
        (message.attachments[0] ? describeAttachment(message.attachments[0]) : 'New message');
      const title =
        space.kind === 'space'
          ? `${author.name} in ${space.name}${message.threadId ? ' (thread)' : ''}`
          : author.name;
      const payload: ChatPushPayload = {
        title,
        body: text.slice(0, 240),
        spaceId: space._id.toHexString(),
        messageId: message._id.toHexString(),
        tag: space._id.toHexString(),
        icon:
          author.teamAvatarAt || author.avatar
            ? `/api/chat/avatars/${author._id.toHexString()}`
            : null,
      };
      const results = await Promise.all(subs.map((s) => pushTransport.send(s, payload)));
      const gone = subs.filter((_, i) => !results[i]).map((s) => s._id);
      if (gone.length) await collections.chatPushSubscriptions().deleteMany({ _id: { $in: gone } });
    } catch (error) {
      logger.error({ err: error }, 'Could not send chat push notifications');
    }
  },
};
