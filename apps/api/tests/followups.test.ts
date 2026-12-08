import { ObjectId } from 'mongodb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FollowUpDto, LeadDetailDto } from '@muvance/shared';
import { collections } from '@/db/client';
import { pushSender } from '@/modules/devices/devices.service';
import { followUpsService } from '@/modules/followups/followups.service';
import { signedIn } from './helpers';

const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60_000).toISOString();

async function newLead(phone: string) {
  const { agent, user } = await signedIn('member');
  const id = (await agent.post('/api/leads').send({ name: 'Rafi', phone })).body.id as string;
  const detail = async () => (await agent.get(`/api/leads/${id}`)).body as LeadDetailDto;
  return { agent, user, id, detail };
}

describe('calls and their outcomes', () => {
  it('counts attempts with no answer, and resets them once you reach the lead', async () => {
    const { agent, id, detail } = await newLead('01788000001');
    const call = (outcome: string, body = '') =>
      agent.post(`/api/leads/${id}/activities`).send({ type: 'call', outcome, body });

    expect((await call('no_answer')).status).toBe(201);
    const again = await call('no_answer', 'Phone off');
    expect(again.body.body).toBe('Didn’t pick up (attempt 2): Phone off');
    let { lead } = await detail();
    expect(lead).toMatchObject({
      callAttempts: 2,
      lastCallOutcome: 'no_answer',
      lastContactedAt: null,
    });

    await call('connected', 'Interested, sells shoes');
    ({ lead } = await detail());
    expect(lead).toMatchObject({ callAttempts: 0, lastCallOutcome: 'connected' });
    expect(lead.lastContactedAt).not.toBeNull();

    // A call needs an outcome or a summary; a note needs text.
    expect((await agent.post(`/api/leads/${id}/activities`).send({ type: 'call' })).status).toBe(
      400,
    );
    expect((await agent.post(`/api/leads/${id}/activities`).send({ type: 'note' })).status).toBe(
      400,
    );
  });
});

describe('follow-ups', () => {
  afterEach(() => vi.restoreAllMocks());

  it('are set with a call, listed, finished by the next call, and keep nextFollowUpAt', async () => {
    const { agent, id, detail } = await newLead('01788000002');
    const dueAt = inHours(2);
    await agent.post(`/api/leads/${id}/activities`).send({
      type: 'call',
      outcome: 'call_back',
      body: 'In a meeting',
      followUp: { dueAt, note: 'Call after 4 PM' },
    });

    let d = await detail();
    expect(d.lead.nextFollowUpAt).toBe(dueAt);
    expect(d.followUps).toHaveLength(1);
    expect(d.followUps[0]).toMatchObject({
      status: 'open',
      channel: 'call',
      note: 'Call after 4 PM',
    });
    const followUpId = d.followUps[0]!.id;

    const open = (await agent.get('/api/follow-ups')).body as FollowUpDto[];
    expect(open.map((f) => f.id)).toContain(followUpId);
    expect(open.find((f) => f.id === followUpId)?.lead?.name).toBe('Rafi');

    // Calling for it finishes it; the next one becomes the lead's next follow-up.
    const later = inHours(48);
    await agent.post(`/api/leads/${id}/activities`).send({
      type: 'call',
      outcome: 'no_answer',
      followUpId,
      followUp: { dueAt: later, channel: 'whatsapp' },
    });
    d = await detail();
    expect(d.followUps.find((f) => f.id === followUpId)?.status).toBe('done');
    expect(d.lead.nextFollowUpAt).toBe(later);

    const done = (await agent.get('/api/follow-ups').query({ status: 'done' })).body;
    expect(done.map((f: FollowUpDto) => f.id)).toContain(followUpId);
  });

  it('can be moved and cancelled, and are cancelled when the lead is lost', async () => {
    const { agent, id, detail } = await newLead('01788000003');
    const created = await agent
      .post(`/api/leads/${id}/follow-ups`)
      .send({ dueAt: inHours(1), note: 'Send prices' });
    expect(created.status).toBe(201);

    const moved = inHours(26);
    const res = await agent.patch(`/api/follow-ups/${created.body.id}`).send({ dueAt: moved });
    expect(res.body).toMatchObject({ dueAt: moved, status: 'open' });
    expect((await detail()).lead.nextFollowUpAt).toBe(moved);

    await agent.patch(`/api/follow-ups/${created.body.id}`).send({ status: 'cancelled' });
    expect((await detail()).lead.nextFollowUpAt).toBeNull();

    await agent.post(`/api/leads/${id}/follow-ups`).send({ dueAt: inHours(3) });
    const lost = await agent
      .patch(`/api/leads/${id}`)
      .send({ stage: 'lost', lostReason: 'unreachable' });
    expect(lost.body).toMatchObject({ stage: 'lost', nextFollowUpAt: null });
    expect((await detail()).followUps.filter((f) => f.status === 'open')).toHaveLength(0);
  });

  it('flags open leads with no next step, and counts follow-ups due', async () => {
    const { agent, id } = await newLead('01788000004');
    const noStep = async () =>
      (
        (await agent.get('/api/leads').query({ nextStep: 'none', pageSize: 200 })).body.items as {
          id: string;
        }[]
      ).map((l) => l.id);
    expect(await noStep()).toContain(id);

    await agent.post(`/api/leads/${id}/follow-ups`).send({ dueAt: inHours(-1) });
    expect(await noStep()).not.toContain(id);
    const due = (await agent.get('/api/leads').query({ nextStep: 'due' })).body.items;
    expect(due.map((l: { id: string }) => l.id)).toContain(id);

    const dashboard = (await agent.get('/api/dashboard')).body;
    expect(dashboard.totals.followUpsDue).toBeGreaterThanOrEqual(1);
    expect(typeof dashboard.totals.noNextStep).toBe('number');
  });

  it('send one phone reminder when due, to whoever set it, with no Requalify button', async () => {
    const { agent, user, id } = await newLead('01788000005');
    await collections.devices().insertOne({
      _id: new ObjectId(),
      token: `phone-${'x'.repeat(40)}`,
      userId: user._id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await agent
      .post(`/api/leads/${id}/follow-ups`)
      .send({ dueAt: inHours(-0.1), note: 'Ask about the budget' });
    const send = vi.spyOn(pushSender, 'send').mockResolvedValue([]);

    await followUpsService.sendDueReminders();
    await followUpsService.sendDueReminders(); // Once only.
    const mine = send.mock.calls.filter(([, m]) => m.leadId === id);
    expect(mine).toHaveLength(1);
    expect(mine[0]![1]).toMatchObject({ kind: 'follow_up', body: 'Ask about the budget' });
    expect(mine[0]![0]).toEqual([`phone-${'x'.repeat(40)}`]);
  });
});

describe('booking a call from To requalify', () => {
  it('marks the meeting and the lead as requalified, with the notes', async () => {
    const { agent, id, detail } = await newLead('01788000006');
    await agent.patch(`/api/leads/${id}`).send({ stage: 'disqualified' });
    const res = await agent.post(`/api/leads/${id}/meetings`).send({
      type: 'discovery',
      startsAt: inHours(40),
      notes: 'Has a shop, 3 lakh a month',
    });
    expect(res.body).toMatchObject({ fromRequalify: true, notes: 'Has a shop, 3 lakh a month' });

    const d = await detail();
    expect(d.lead).toMatchObject({ stage: 'discovery_booked', track: 'established' });
    expect(d.lead.requalifiedAt).not.toBeNull();
    expect(d.activities.some((a) => a.body.includes('from To requalify'))).toBe(true);

    // A normal booking isn't marked.
    const other = await newLead('01788000007');
    const plain = await other.agent
      .post(`/api/leads/${other.id}/meetings`)
      .send({ type: 'discovery', startsAt: inHours(70) });
    expect(plain.body.fromRequalify).toBe(false);
  });
});

describe('a booked call that didn’t happen', () => {
  it('frees the slot, logs the reason and notes, and sets the follow-up', async () => {
    const { agent, id, detail } = await newLead('01788000008');
    const startsAt = inHours(30);
    const meeting = (
      await agent.post(`/api/leads/${id}/meetings`).send({ type: 'discovery', startsAt })
    ).body as { id: string };

    // Talking to them isn't a reason it didn't happen; "Other" needs notes.
    const send = (body: object) => agent.post(`/api/leads/${id}/activities`).send(body);
    expect((await send({ type: 'call', outcome: 'connected', meetingId: meeting.id })).status).toBe(
      400,
    );
    expect((await send({ type: 'call', outcome: 'other', meetingId: meeting.id })).status).toBe(
      400,
    );

    const dueAt = inHours(2);
    const res = await send({
      type: 'call',
      outcome: 'no_answer',
      body: 'Phone off',
      meetingId: meeting.id,
      followUp: { dueAt },
    });
    expect(res.status).toBe(201);
    expect(res.body.body).toBe(
      'Discovery call didn’t happen. Didn’t pick up (attempt 1): Phone off',
    );

    let d = await detail();
    expect(d.meetings[0]!.status).toBe('no_show');
    expect(d.lead).toMatchObject({ nextMeetingAt: null, nextFollowUpAt: dueAt, callAttempts: 1 });

    // The same call can't be marked twice.
    expect((await send({ type: 'call', outcome: 'no_answer', meetingId: meeting.id })).status).toBe(
      404,
    );

    // Busy or asked to reschedule: the call is called off and its time is free again.
    const again = (
      await agent.post(`/api/leads/${id}/meetings`).send({ type: 'discovery', startsAt })
    ).body as { id: string };
    await send({ type: 'call', outcome: 'call_back', meetingId: again.id });
    d = await detail();
    expect(d.meetings.find((m) => m.id === again.id)!.status).toBe('cancelled');
    expect(d.lead.callAttempts).toBe(0);
  });
});

describe('assigning a lead to a teammate', () => {
  afterEach(() => vi.restoreAllMocks());

  it('hands the lead over, alerts them now with its own sound, and shows who gave it', async () => {
    const { agent, user: me, id, detail } = await newLead('01788000009');
    const { agent: theirs, user: them } = await signedIn('member');
    await collections.devices().insertOne({
      _id: new ObjectId(),
      token: `their-phone-${'y'.repeat(40)}`,
      userId: them._id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const send = vi.spyOn(pushSender, 'send').mockResolvedValue([]);

    const res = await agent.post(`/api/leads/${id}/follow-ups`).send({
      channel: 'ad_access',
      dueAt: new Date().toISOString(),
      note: 'Agreed to give access, send the request to his business manager',
      assigneeId: them._id.toHexString(),
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      channel: 'ad_access',
      assignee: { id: them._id.toHexString() },
      createdBy: { id: me._id.toHexString() },
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    const [tokens, message] = send.mock.calls[0]!;
    expect(tokens).toEqual([`their-phone-${'y'.repeat(40)}`]);
    expect(message).toMatchObject({ leadId: id, kind: 'assignment' });
    expect(message.title).toContain('Get ad account access');

    const d = await detail();
    expect(d.lead.assignee?.id).toBe(them._id.toHexString());
    expect(d.activities.some((a) => a.body.startsWith(`Assigned to ${them.name}`))).toBe(true);

    // Already due, so that alert was the reminder: no second one.
    send.mockClear();
    await followUpsService.sendDueReminders();
    expect(send.mock.calls.filter(([, m]) => m.leadId === id)).toHaveLength(0);

    // It's on their list.
    const list = (await theirs.get('/api/follow-ups?mine=true')).body as FollowUpDto[];
    expect(list.some((f) => f.leadId === id)).toBe(true);

    // Viewers can't be given work.
    const { user: viewer } = await signedIn('viewer');
    const bad = await agent
      .post(`/api/leads/${id}/follow-ups`)
      .send({ dueAt: inHours(1), assigneeId: viewer._id.toHexString() });
    expect(bad.status).toBe(400);
  });
});
