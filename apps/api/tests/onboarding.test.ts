import { ObjectId } from 'mongodb';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { collections, getDb, migrate } from '@/db/client';
import { app, bookingDetails, openSlots, signedIn } from './helpers';

const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60_000).toISOString();

describe('onboarding: established businesses', () => {
  it('runs discovery -> ad access -> test campaign -> review -> offer -> onboarded', async () => {
    const { agent } = await signedIn('member');
    const id = (await agent.post('/api/leads').send({ name: 'Est', phone: '01766000001' })).body.id;
    const call = await agent
      .post(`/api/leads/${id}/meetings`)
      .send({ type: 'discovery', startsAt: inHours(30) });
    await agent.patch(`/api/meetings/${call.body.id}`).send({ status: 'completed' });

    await agent.patch(`/api/leads/${id}`).send({ stage: 'ad_access' });
    let lead = (await agent.get(`/api/leads/${id}`)).body.lead;
    expect(lead).toMatchObject({ stage: 'ad_access', track: 'established' });
    expect(lead.trial.adAccess).toBe(false);

    await agent.patch(`/api/leads/${id}`).send({
      stage: 'test_running',
      trial: { adAccess: true, startDate: '2026-12-08', days: 5, budget: 10_000 },
    });
    lead = (await agent.get(`/api/leads/${id}`)).body.lead;
    expect(lead.stage).toBe('test_running');
    expect(lead.trial).toMatchObject({ adAccess: true, days: 5, budget: 10_000 });
    expect(lead.trial.adAccessAt).not.toBeNull();

    await agent
      .patch(`/api/leads/${id}`)
      .send({ stage: 'team_review', trial: { results: 'ROAS 3.1' } });
    const offer = await agent
      .post(`/api/leads/${id}/meetings`)
      .send({ type: 'proposal', startsAt: inHours(60) });
    expect(offer.status).toBe(201);
    expect((await agent.get(`/api/leads/${id}`)).body.lead.stage).toBe('proposal_booked');

    lead = (await agent.patch(`/api/leads/${id}`).send({ stage: 'won' })).body;
    expect(lead).toMatchObject({ stage: 'won', track: 'established' });
    expect(lead.decidedAt).not.toBeNull();
  });
});

describe('onboarding: disqualify and call back', () => {
  it('disqualifying frees the booked slot and lists the lead for a call back', async () => {
    const [slot] = await openSlots();
    await request(app)
      .post('/api/bookings')
      .send({ ...bookingDetails, phone: '01766000002', startsAt: slot });
    const lead = await collections.leads().findOne({ phoneKey: '1766000002' });
    const { agent } = await signedIn('member');

    const res = await agent
      .patch(`/api/leads/${lead!._id}`)
      .send({ stage: 'disqualified', disqualifyNote: 'New business, no sales yet' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ stage: 'disqualified', nextMeetingAt: null });
    expect(res.body.disqualifiedAt).not.toBeNull();
    expect(await openSlots()).toContain(slot);

    // Not in the main list; in its own.
    const active = await agent.get('/api/leads').query({ excludeLost: 'true', pageSize: 200 });
    expect(active.body.items.map((l: { id: string }) => l.id)).not.toContain(res.body.id);
    const callBack = await agent.get('/api/leads').query({ stage: 'disqualified' });
    expect(callBack.body.items.map((l: { id: string }) => l.id)).toContain(res.body.id);
  });

  it('a new call after the call back puts them on the established track', async () => {
    const { agent } = await signedIn('member');
    const id = (await agent.post('/api/leads').send({ name: 'Back', phone: '01766000003' })).body
      .id;
    await agent.patch(`/api/leads/${id}`).send({ stage: 'disqualified' });
    await agent
      .post(`/api/leads/${id}/meetings`)
      .send({ type: 'discovery', startsAt: inHours(80) });
    const lead = (await agent.get(`/api/leads/${id}`)).body.lead;
    expect(lead).toMatchObject({ stage: 'discovery_booked', track: 'established' });
  });
});

describe('onboarding: Growth Guideline checkout', () => {
  const details = {
    name: 'Nadia',
    phone: '01766000010',
    businessName: 'Nadia Crafts',
    businessType: 'Handmade jewellery',
  };

  it('checkout -> payment -> intake -> prep -> presentation -> delivered', async () => {
    const start = await request(app).post('/api/guideline/checkout').send(details);
    expect(start.status).toBe(201);
    expect(start.body.price).toBe(2500);
    const { token } = start.body;

    let lead = await collections.leads().findOne({ phoneKey: '1766000010' });
    expect(lead).toMatchObject({
      stage: 'guideline_offered',
      track: 'early_stage',
      source: 'guideline',
    });

    // Can't book the intake before paying.
    const [slot] = await openSlots();
    const early = await request(app)
      .post('/api/guideline/meeting')
      .send({ token, startsAt: slot, timeZone: 'Asia/Dhaka' });
    expect(early.status).toBe(400);

    const pay = await request(app)
      .post('/api/guideline/pay')
      .send({ token, method: 'bkash', senderNumber: '01766000010', reference: 'ABC123XYZ' });
    expect(pay.status).toBe(200);

    const { agent } = await signedIn('member');
    const toCheck = (await agent.get('/api/leads/checkouts')).body.toCheck;
    expect(toCheck.map((l: { phone: string }) => l.phone)).toContain('01766000010');

    const meeting = await request(app)
      .post('/api/guideline/meeting')
      .send({ token, startsAt: slot, timeZone: 'Asia/Dhaka' });
    expect(meeting.status).toBe(201);
    lead = await collections.leads().findOne({ phoneKey: '1766000010' });
    expect(lead?.stage).toBe('intake_booked');
    expect(await openSlots()).not.toContain(slot);

    const id = lead!._id.toHexString();
    const confirmed = await agent
      .post(`/api/leads/${id}/guideline-payment`)
      .send({ status: 'paid' });
    expect(confirmed.body.guideline).toMatchObject({
      payment: 'paid',
      method: 'bkash',
      reference: 'ABC123XYZ',
      amount: 2500,
    });

    const detail = (await agent.get(`/api/leads/${id}`)).body;
    const intake = detail.meetings.find((m: { type: string }) => m.type === 'intake');
    await agent.patch(`/api/meetings/${intake.id}`).send({ status: 'completed' });
    expect((await agent.get(`/api/leads/${id}`)).body.lead.stage).toBe('guideline_prep');

    const presentation = await agent
      .post(`/api/leads/${id}/meetings`)
      .send({ type: 'presentation', startsAt: inHours(100) });
    expect((await agent.get(`/api/leads/${id}`)).body.lead.stage).toBe('presentation_booked');
    await agent.patch(`/api/meetings/${presentation.body.id}`).send({ status: 'completed' });
    const done = (await agent.get(`/api/leads/${id}`)).body.lead;
    expect(done.stage).toBe('guideline_delivered');
    expect(done.guideline.deliveredAt).not.toBeNull();
  });

  it('lists abandoned checkouts, and pay-after-presentation leads', async () => {
    await request(app)
      .post('/api/guideline/checkout')
      .send({ ...details, phone: '01766000011' });
    // Started over half an hour ago and never paid.
    await collections
      .leads()
      .updateOne(
        { phoneKey: '1766000011' },
        { $set: { 'guideline.checkoutStartedAt': new Date(Date.now() - 60 * 60_000) } },
      );
    const { agent } = await signedIn('member');
    let checkouts = (await agent.get('/api/leads/checkouts')).body;
    const abandoned = checkouts.abandoned.find((l: { phone: string }) => l.phone === '01766000011');
    expect(abandoned).toBeTruthy();

    await agent.post(`/api/leads/${abandoned.id}/guideline-payment`).send({ status: 'pay_later' });
    checkouts = (await agent.get('/api/leads/checkouts')).body;
    expect(checkouts.abandoned.map((l: { id: string }) => l.id)).not.toContain(abandoned.id);
    expect(checkouts.payLater.map((l: { id: string }) => l.id)).toContain(abandoned.id);
  });

  it('joins an existing disqualified lead with the same phone', async () => {
    const { agent } = await signedIn('member');
    const id = (await agent.post('/api/leads').send({ name: 'Old', phone: '+880 1766-000012' }))
      .body.id;
    await agent.patch(`/api/leads/${id}`).send({ stage: 'disqualified' });
    await request(app)
      .post('/api/guideline/checkout')
      .send({ ...details, phone: '01766000012' });
    const lead = (await agent.get(`/api/leads/${id}`)).body.lead;
    expect(lead).toMatchObject({ stage: 'guideline_offered', track: 'early_stage' });
  });

  it('rejects an unknown checkout token', async () => {
    const res = await request(app)
      .post('/api/guideline/pay')
      .send({
        token: 'x'.repeat(43),
        method: 'bkash',
        senderNumber: '0170000',
        reference: 'ABCD1',
      });
    expect(res.status).toBe(404);
  });
});

describe('onboarding: leads lost before the two tracks', () => {
  it('moves them to To requalify once; newer and established losses stay lost', async () => {
    const { agent } = await signedIn('member');
    const make = async (phone: string) =>
      (await agent.post('/api/leads').send({ name: phone, phone })).body.id as string;
    const [oldId, newId, establishedId] = await Promise.all([
      make('01766000101'),
      make('01766000102'),
      make('01766000103'),
    ]);
    for (const id of [oldId, newId, establishedId]) {
      await agent.patch(`/api/leads/${id}`).send({ stage: 'lost', lostReason: 'too_small' });
    }
    const leads = collections.leads();
    const before = new Date('2026-12-01T10:00:00Z');
    await leads.updateOne(
      { _id: new ObjectId(oldId) },
      { $set: { decidedAt: before, track: null, lostNote: 'No sales yet' } },
    );
    await leads.updateOne(
      { _id: new ObjectId(establishedId) },
      { $set: { decidedAt: before, track: 'established' } },
    );

    await migrate(getDb());
    await migrate(getDb()); // Safe to run again.

    const old = (await agent.get(`/api/leads/${oldId}`)).body;
    expect(old.lead).toMatchObject({ stage: 'disqualified', lostReason: null, decidedAt: null });
    expect(old.lead.disqualifiedAt).toBe(before.toISOString());
    const moves = old.activities.filter((a: { body: string }) => a.body.includes('To requalify'));
    expect(moves).toHaveLength(1);
    expect(moves[0].body).toContain('No sales yet');

    expect((await agent.get(`/api/leads/${newId}`)).body.lead.stage).toBe('lost');
    expect((await agent.get(`/api/leads/${establishedId}`)).body.lead.stage).toBe('lost');
  });
});
