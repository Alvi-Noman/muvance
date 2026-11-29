import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  ChatBootstrapDto,
  ChatCallJoinDto,
  ChatMessagePage,
  ChatSpaceDto,
} from '@muvance/shared';
import { ObjectId } from 'mongodb';
import { collections } from '@/db/client';
import { chatCalls } from '@/modules/chat/calls';
import { muvancePerson, signedIn } from './helpers';

// LiveKit (the media server) is replaced: tests say who is in a call's room.
const room = vi.hoisted(() => ({ people: new Map<string, string[]>(), created: [] as string[] }));
vi.mock('@/modules/meet/livekit', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/modules/meet/livekit')>();
  return {
    livekit: {
      ...real.livekit,
      ensureChatRoom: vi.fn(async (name: string) => {
        room.created.push(name);
      }),
      participants: vi.fn(async (name: string) =>
        (room.people.get(name) ?? []).map((identity) => ({ identity, name: identity, tracks: [] })),
      ),
      end: vi.fn(async () => {}),
    },
  };
});

let admin: Awaited<ReturnType<typeof signedIn>>['agent'];

beforeAll(async () => {
  admin = (await signedIn('admin')).agent;
});

async function teammate(localPart: string) {
  const { agent } = await muvancePerson(admin, localPart);
  const me = await agent.get('/api/chat/me');
  expect(me.status).toBe(200);
  return { agent, id: me.body.id as string };
}

const bootstrap = async (agent: request.Agent) =>
  (await agent.get('/api/chat/bootstrap')).body as ChatBootstrapDto;

const messages = async (agent: request.Agent, spaceId: string) =>
  ((await agent.get(`/api/chat/spaces/${spaceId}/messages`)).body as ChatMessagePage).messages;

async function dm(a: { agent: request.Agent }, b: { id: string }) {
  const res = await a.agent.post('/api/chat/dms').send({ userId: b.id });
  expect([200, 201]).toContain(res.status);
  return res.body as ChatSpaceDto;
}

describe('Muvance Chat calls', () => {
  it('rings the other person, and records how long a direct call lasted', async () => {
    const ana = await teammate('anna');
    const raj = await teammate('rajib');
    const space = await dm(ana, raj);

    const started = await ana.agent
      .post(`/api/chat/spaces/${space.id}/calls`)
      .send({ video: true });
    expect(started.status).toBe(201);
    const { call, token } = started.body as ChatCallJoinDto;
    expect(token).toBeTruthy();
    expect(call).toMatchObject({ spaceId: space.id, video: true, startedBy: ana.id });
    // No cap on people: a room of its own, made with no limit.
    expect(room.created).toContain(`chat-${call.id}`);

    // Raj's app knows a call is ringing.
    expect((await bootstrap(raj.agent)).calls.map((c) => c.id)).toEqual([call.id]);
    // Someone outside the conversation can't join.
    const outsider = await teammate('zedd');
    expect((await outsider.agent.post(`/api/chat/calls/${call.id}/join`)).status).toBe(404);

    const answered = await raj.agent.post(`/api/chat/calls/${call.id}/join`);
    expect(answered.status).toBe(200);
    expect((answered.body as ChatCallJoinDto).call.joinedIds).toEqual([ana.id, raj.id]);
    // Pretend they talked for a while.
    await collections
      .chatCalls()
      .updateOne(
        { _id: new ObjectId(call.id) },
        { $set: { answeredAt: new Date(Date.now() - 125_000) } },
      );

    // Either person hanging up ends a direct call.
    room.people.set(`chat-${call.id}`, [ana.id]);
    expect((await raj.agent.post(`/api/chat/calls/${call.id}/leave`)).status).toBe(204);
    expect((await bootstrap(ana.agent)).calls).toEqual([]);

    const record = (await messages(ana.agent, space.id)).at(-1)!;
    expect(record.authorId).toBe(ana.id);
    expect(record.call).toMatchObject({ video: true, outcome: 'ended' });
    expect(record.call!.seconds).toBeGreaterThanOrEqual(124);
    // A call you talked on isn't "unread".
    const rajSpace = (await bootstrap(raj.agent)).spaces.find((s) => s.id === space.id)!;
    expect(rajSpace.unread).toBe(0);
    expect(rajSpace.lastMessage?.text).toMatch(/Video call · 2 min/);
  });

  it('ends a declined direct call, and counts missed calls as unread', async () => {
    const kim = await teammate('kimi');
    const lee = await teammate('leena');
    const space = await dm(kim, lee);

    const first = (await kim.agent.post(`/api/chat/spaces/${space.id}/calls`).send({})).body
      .call as ChatCallJoinDto['call'];
    expect(first.video).toBe(false);
    expect((await lee.agent.post(`/api/chat/calls/${first.id}/decline`)).status).toBe(204);
    expect((await bootstrap(kim.agent)).calls).toEqual([]);
    expect((await messages(kim.agent, space.id)).at(-1)!.call).toMatchObject({
      outcome: 'declined',
      seconds: 0,
    });

    // Nobody answers: once the ringing time is up, it's a missed call.
    const second = (await kim.agent.post(`/api/chat/spaces/${space.id}/calls`).send({})).body
      .call as ChatCallJoinDto['call'];
    await collections
      .chatCalls()
      .updateOne(
        { _id: new ObjectId(second.id) },
        { $set: { startedAt: new Date(Date.now() - 60_000) } },
      );
    await chatCalls.sweep();
    expect((await bootstrap(lee.agent)).calls.find((c) => c.id === second.id)).toBeUndefined();
    const leeSpace = (await bootstrap(lee.agent)).spaces.find((s) => s.id === space.id)!;
    expect(leeSpace.unread).toBe(2);
    expect(leeSpace.lastMessage?.text).toBe('📞 Missed voice call');
  });

  it('lets everyone in a group join the same call, which ends when the last person leaves', async () => {
    const mo = await teammate('moe');
    const ivy = await teammate('ivana');
    const sam = await teammate('samir');
    const group = (
      await mo.agent
        .post('/api/chat/spaces')
        .send({ name: 'Launch', description: '', memberIds: [ivy.id, sam.id] })
    ).body as ChatSpaceDto;

    const call = (
      (await mo.agent.post(`/api/chat/spaces/${group.id}/calls`).send({ video: false }))
        .body as ChatCallJoinDto
    ).call;
    // Starting a call where one is going on joins it.
    const again = await ivy.agent.post(`/api/chat/spaces/${group.id}/calls`).send({ video: true });
    expect(again.status).toBe(200);
    expect((again.body as ChatCallJoinDto).call.id).toBe(call.id);
    // One person saying no doesn't end a group call.
    expect((await sam.agent.post(`/api/chat/calls/${call.id}/decline`)).status).toBe(204);
    expect((await bootstrap(sam.agent)).calls.map((c) => c.declinedIds)).toEqual([[sam.id]]);

    // Mo leaves; Ivy is still talking.
    const name = `chat-${call.id}`;
    room.people.set(name, [mo.id, ivy.id]);
    await mo.agent.post(`/api/chat/calls/${call.id}/leave`);
    expect((await bootstrap(ivy.agent)).calls).toHaveLength(1);
    // Sam changes their mind and joins.
    expect((await sam.agent.post(`/api/chat/calls/${call.id}/join`)).status).toBe(200);

    // The room empties: the call is over.
    room.people.set(name, [ivy.id]);
    await ivy.agent.post(`/api/chat/calls/${call.id}/leave`);
    expect((await bootstrap(sam.agent)).calls).toEqual([]);
    expect((await messages(sam.agent, group.id)).at(-1)!.call).toMatchObject({ outcome: 'ended' });
    // Joining a call that's over says so.
    expect((await sam.agent.post(`/api/chat/calls/${call.id}/join`)).status).toBe(404);
  });
});
