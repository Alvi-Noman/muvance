import { Router, type Request } from 'express';
import { ObjectId } from 'mongodb';
import { chatStartCallSchema, type ChatCallDto, type ChatCallJoinDto } from '@muvance/shared';
import { collections, isDuplicateKeyError } from '@/db/client';
import type { ChatCallDoc, ChatMessageDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { toObjectId } from '@/lib/object-id';
import { validateBody } from '@/middlewares/validate';
import { livekit } from '@/modules/meet/livekit';
import { HttpError } from '@/utils/http-error';
import { chatService, toMessageDto } from './chat.service';
import { hub } from './hub';
import { chatPush } from './push';
import { chatSession } from './session';

/**
 * Voice and video calls in Muvance Chat. Anyone in a conversation can start one; the others are
 * rung (in the app, and by push notification). Audio and video go through LiveKit, the media
 * server behind meet.muvance.com, with no limit on how many people join.
 */

/** How long people are rung before a call nobody answers is a missed call. */
export const RING_SECONDS = 45;

export function toCallDto(call: ChatCallDoc): ChatCallDto {
  return {
    id: call._id.toHexString(),
    spaceId: call.spaceId.toHexString(),
    video: call.video,
    startedBy: call.startedBy.toHexString(),
    startedAt: call.startedAt.toISOString(),
    joinedIds: call.joinedIds.map((id) => id.toHexString()),
    declinedIds: call.declinedIds.map((id) => id.toHexString()),
  };
}

async function announce(call: ChatCallDoc) {
  hub.send(await chatService.memberIds(call.spaceId), { type: 'call', call: toCallDto(call) });
}

async function liveCall(id: string, userId: ObjectId) {
  const call = await collections
    .chatCalls()
    .findOne({ _id: toObjectId(id, 'Call'), endedAt: null });
  if (!call) throw HttpError.notFound('This call has ended.');
  const { space } = await chatService.requireMember(call.spaceId.toHexString(), userId);
  return { call, space };
}

async function joinDto(call: ChatCallDoc, req: Request): Promise<ChatCallJoinDto> {
  const user = chatSession(req).user;
  return {
    call: toCallDto(call),
    token: await livekit.chatToken(call.room, user._id.toHexString(), user.name),
  };
}

/** People in the call's room now (by chat user id). */
async function inRoom(call: ChatCallDoc) {
  return (await livekit.participants(call.room)).map((p) => p.identity);
}

/** Conversations where a call has been down to one person (or none) since this time. */
const lonelySince = new Map<string, number>();

export const chatCalls = {
  async active(spaceIds: ObjectId[]) {
    if (!spaceIds.length) return [];
    const calls = await collections
      .chatCalls()
      .find({ spaceId: { $in: spaceIds }, endedAt: null })
      .toArray();
    return calls.map(toCallDto);
  },

  /**
   * Ends a call (once, however many times it's asked) and leaves its record in the conversation:
   * how long people talked, or that it was missed or declined.
   */
  async end(callId: ObjectId) {
    const now = new Date();
    const call = await collections
      .chatCalls()
      .findOneAndUpdate(
        { _id: callId, endedAt: null },
        { $set: { endedAt: now } },
        { returnDocument: 'after' },
      );
    if (!call) return;
    lonelySince.delete(call._id.toHexString());
    const memberIds = await chatService.memberIds(call.spaceId);
    hub.send(memberIds, {
      type: 'call-ended',
      callId: call._id.toHexString(),
      spaceId: call.spaceId.toHexString(),
    });
    await livekit.end(call.room).catch((error: unknown) => {
      logger.warn({ err: error, room: call.room }, 'Could not close a chat call room');
    });

    const space = await collections.chatSpaces().findOne({ _id: call.spaceId });
    if (!space) return;
    const outcome = call.answeredAt
      ? 'ended'
      : space.kind === 'dm' && call.declinedIds.length
        ? 'declined'
        : 'missed';
    const seconds = call.answeredAt
      ? Math.max(1, Math.round((now.getTime() - call.answeredAt.getTime()) / 1000))
      : 0;
    const message: ChatMessageDoc = {
      _id: new ObjectId(),
      spaceId: call.spaceId,
      authorId: call.startedBy,
      text: '',
      threadId: null,
      replyCount: 0,
      lastReplyAt: null,
      replierIds: [],
      attachments: [],
      reactions: [],
      mentions: [],
      editedAt: null,
      deletedAt: null,
      createdAt: now,
      quote: null,
      forwarded: false,
      pinnedAt: null,
      pinnedBy: null,
      linkPreview: null,
      call: { video: call.video, outcome, seconds },
    };
    await collections.chatMessages().insertOne(message);
    await collections
      .chatSpaces()
      .updateOne({ _id: space._id }, { $set: { lastMessageAt: now, updatedAt: now } });
    hub.send(memberIds, { type: 'message', message: toMessageDto(message) });

    // The ringing notification becomes "Missed call" for the people who never picked up.
    if (outcome !== 'ended') {
      const caller = await collections.chatUsers().findOne({ _id: call.startedBy });
      if (caller) void chatPush.callOver(call, space, caller);
    }
  },

  /**
   * Every few seconds: ends calls nobody answered in time, calls everyone has left, and direct
   * calls where one person has been gone a little while (their app closed without hanging up).
   */
  async sweep() {
    const calls = await collections.chatCalls().find({ endedAt: null }).toArray();
    const now = Date.now();
    for (const call of calls) {
      const key = call._id.toHexString();
      const age = now - call.startedAt.getTime();
      const people = await inRoom(call);
      if (!call.answeredAt && age > (RING_SECONDS + 5) * 1000) {
        await this.end(call._id);
        continue;
      }
      // Give the caller a moment to connect before an empty room counts.
      if (age < 20_000) continue;
      const space = await collections.chatSpaces().findOne({ _id: call.spaceId });
      const lonely =
        people.length === 0 || (space?.kind === 'dm' && call.answeredAt && people.length < 2);
      if (!lonely) {
        lonelySince.delete(key);
        continue;
      }
      // A dropped connection gets 20 seconds to come back.
      const since = lonelySince.get(key);
      if (since === undefined) lonelySince.set(key, now);
      else if (now - since >= 20_000) await this.end(call._id);
    }
  },
};

export const chatCallsRouter = Router();

const meOf = (req: Request) => chatSession(req).user;

/** Starts a call in a conversation, or joins the one already going on there. */
chatCallsRouter.post('/spaces/:id/calls', validateBody(chatStartCallSchema), async (req, res) => {
  const user = meOf(req);
  const { space } = await chatService.requireMember(String(req.params.id), user._id);
  if (space.kind === 'dm') {
    const otherId = (await chatService.memberIds(space._id)).find(
      (id) => id !== user._id.toHexString(),
    );
    const other = otherId
      ? await collections.chatUsers().findOne({ _id: new ObjectId(otherId) })
      : null;
    if (!other || other.status === 'removed') {
      throw HttpError.badRequest("This person isn't in Muvance Chat any more.");
    }
  }

  const existing = await collections.chatCalls().findOne({ spaceId: space._id, endedAt: null });
  if (existing) return void res.json(await joinCall(existing, req));

  const id = new ObjectId();
  const call: ChatCallDoc = {
    _id: id,
    spaceId: space._id,
    room: `chat-${id.toHexString()}`,
    video: (req.body as { video: boolean }).video,
    startedBy: user._id,
    startedAt: new Date(),
    answeredAt: null,
    joinedIds: [user._id],
    declinedIds: [],
    endedAt: null,
  };
  await livekit.ensureChatRoom(call.room);
  try {
    await collections.chatCalls().insertOne(call);
  } catch (error) {
    // Two people started a call at the same moment: both end up in the first one.
    if (!isDuplicateKeyError(error)) throw error;
    const first = await collections.chatCalls().findOne({ spaceId: space._id, endedAt: null });
    if (!first) throw error;
    return void res.json(await joinCall(first, req));
  }
  await announce(call);
  void chatPush.ring(call, space, user);
  res.status(201).json(await joinDto(call, req));
});

async function joinCall(call: ChatCallDoc, req: Request) {
  const user = meOf(req);
  const answering = !call.startedBy.equals(user._id) && !call.answeredAt;
  const updated = await collections.chatCalls().findOneAndUpdate(
    { _id: call._id, endedAt: null },
    {
      $addToSet: { joinedIds: user._id },
      $pull: { declinedIds: user._id },
      ...(answering && { $set: { answeredAt: new Date() } }),
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw HttpError.notFound('This call has ended.');
  await announce(updated);
  if (!call.startedBy.equals(user._id)) {
    const space = await collections.chatSpaces().findOne({ _id: call.spaceId });
    if (space) void chatPush.callStop(updated, space, user._id, 'answered');
  }
  return joinDto(updated, req);
}

/** Answers or joins a call. */
chatCallsRouter.post('/calls/:id/join', async (req, res) => {
  const { call } = await liveCall(String(req.params.id), meOf(req)._id);
  res.json(await joinCall(call, req));
});

/** Says no to a call: it stops ringing on all your devices. A declined direct call ends. */
chatCallsRouter.post('/calls/:id/decline', async (req, res) => {
  const user = meOf(req);
  const { call, space } = await liveCall(String(req.params.id), user._id);
  const updated = await collections
    .chatCalls()
    .findOneAndUpdate(
      { _id: call._id, endedAt: null },
      { $addToSet: { declinedIds: user._id } },
      { returnDocument: 'after' },
    );
  if (!updated) return void res.status(204).end();
  void chatPush.callStop(updated, space, user._id, 'declined');
  if (space.kind === 'dm' && !updated.answeredAt) {
    await chatCalls.end(call._id);
  } else {
    await announce(updated);
    // A group call where everyone else said no, before anyone answered, is over.
    const others = (await chatService.memberIds(space._id)).filter(
      (id) => id !== call.startedBy.toHexString(),
    );
    const declined = new Set(updated.declinedIds.map((id) => id.toHexString()));
    if (!updated.answeredAt && others.every((id) => declined.has(id)))
      await chatCalls.end(call._id);
  }
  res.status(204).end();
});

/**
 * Leaving a call. A direct call ends when either person hangs up; a group call when the last
 * person leaves (or the caller gives up before anyone answers).
 */
chatCallsRouter.post('/calls/:id/leave', async (req, res) => {
  const user = meOf(req);
  const { call, space } = await liveCall(String(req.params.id), user._id);
  const others = (await inRoom(call)).filter((id) => id !== user._id.toHexString());
  if (
    space.kind === 'dm' ||
    !others.length ||
    (!call.answeredAt && call.startedBy.equals(user._id))
  ) {
    await chatCalls.end(call._id);
  }
  res.status(204).end();
});
