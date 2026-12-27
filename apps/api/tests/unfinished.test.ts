import { randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collections } from '@/db/client';
import { devicesService } from '@/modules/devices/devices.service';
import { app, bookingDetails, openSlots, signedIn } from './helpers';

const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';

const saveDraft = (fields: Record<string, unknown>) =>
  request(app).post('/api/booking-drafts').set('User-Agent', BROWSER).send(fields);

afterEach(async () => {
  await collections.unfinishedBookings().deleteMany({});
});

describe('unfinished bookings', () => {
  it('saves what people type, keeps the latest, and lists it for the team', async () => {
    const id = randomUUID();
    expect((await saveDraft({ id, phone: '01766-000001' })).status).toBe(204);
    await saveDraft({ id, phone: '01766-000001', name: 'Karim', businessName: 'Karim Store' });

    const { agent } = await signedIn('viewer');
    const res = await agent.get('/api/unfinished-bookings');
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      id,
      name: 'Karim',
      phone: '01766-000001',
      businessName: 'Karim Store',
      existingLead: null,
    });
  });

  it('keeps whatever was typed, even without a phone number', async () => {
    expect((await saveDraft({ id: randomUUID(), phone: '' })).status).toBe(400);
    const id = randomUUID();
    expect((await saveDraft({ id, name: 'Nadia', phone: '017' })).status).toBe(204);
    const { agent } = await signedIn('member');
    const { body } = await agent.get('/api/unfinished-bookings');
    expect(body.items[0]).toMatchObject({ name: 'Nadia', phone: '017', existingLead: null });
    // Nobody to call: can't become a lead.
    expect((await agent.post(`/api/unfinished-bookings/${id}/add-to-leads`)).status).toBe(400);
  });

  const sales = (value: string, pressed = true) => ({
    field: 'monthlySales',
    value,
    at: new Date().toISOString(),
    done: true,
    pressed,
  });

  it('turns away someone who raises their sales after a low answer, and shows both', async () => {
    const visitorId = randomUUID();
    const id = randomUUID();
    await saveDraft({
      id,
      visitorId,
      phone: '01766-000010',
      website: 'shop.com',
      monthlySales: '2 lac',
      history: [sales('2 lac')],
    });
    const [slot] = await openSlots();
    const book = (phone: string, extra = {}) =>
      request(app)
        .post('/api/bookings')
        .send({ ...bookingDetails, phone, startsAt: slot, ...extra });
    // The same number, or the same browser with another number.
    expect((await book('01766-000010')).status).toBe(422);
    expect((await book('01766-000011', { visitorId })).status).toBe(422);

    const { agent } = await signedIn('member');
    const { body } = await agent.get('/api/unfinished-bookings');
    expect(body.items[0]).toMatchObject({ lowSales: true, noWebsite: false, attempted: true });
    expect(body.items[0].history.map((h: { value: string }) => h.value)).toEqual([
      '2 lac',
      '50 lac taka',
      '50 lac taka',
    ]);
    // The team can let them through by taking them off the list.
    await agent.delete(`/api/unfinished-bookings/${id}`);
    expect((await book('01766-000010')).status).toBe(201);
  });

  it('refuses low sales outright, but not an answer fixed before pressing Book', async () => {
    const slot = (await openSlots()).at(-1);
    const book = (monthlySales: string) =>
      request(app)
        .post('/api/bookings')
        .send({ ...bookingDetails, phone: '01766-000012', monthlySales, startsAt: slot });
    expect((await book('3,99,999')).status).toBe(400);
    await saveDraft({
      id: randomUUID(),
      phone: '01766-000012',
      monthlySales: '50,00,000',
      history: [sales('50,000', false), sales('50,00,000')],
    });
    expect((await book('50,00,000')).status).toBe(201);
  });

  it('lets someone with exactly 4 lac book, even if flagged under an older rule', async () => {
    const id = randomUUID();
    await saveDraft({
      id,
      phone: '01766-000014',
      monthlySales: '4,00,000',
      history: [sales('4,00,000')],
    });
    await collections.unfinishedBookings().updateOne({ _id: id }, { $set: { lowSales: '4 lac' } });
    const { agent } = await signedIn('viewer');
    const { body } = await agent.get('/api/unfinished-bookings');
    expect(body.items[0].lowSales).toBe(false);
    const slot = (await openSlots()).at(-1);
    const res = await request(app)
      .post('/api/bookings')
      .send({
        ...bookingDetails,
        phone: '01766-000014',
        monthlySales: '4,00,000',
        startsAt: slot,
      });
    expect(res.status).toBe(201);
  });

  it('marks people without a website of their own', async () => {
    const add = (name: string, fields: object) =>
      saveDraft({ id: randomUUID(), name, phone: '01766-000013', ...fields });
    await add('none', { website: 'no website' });
    await add('facebook', { website: 'facebook.com/shop' });
    await add('skipped', { monthlySales: '9 lac' });
    await add('not there yet', {});
    await add('has one', { website: 'shop.com' });
    const { agent } = await signedIn('viewer');
    const { body } = await agent.get('/api/unfinished-bookings');
    const marked = body.items.filter((i: { noWebsite: boolean }) => i.noWebsite);
    expect(marked.map((i: { name: string }) => i.name).sort()).toEqual([
      'facebook',
      'none',
      'skipped',
    ]);
  });

  it('drops off the list when the person books after all', async () => {
    const visitorId = randomUUID();
    await saveDraft({ id: randomUUID(), visitorId, phone: '01766-000002', name: 'Lima' });
    const [slot] = await openSlots();
    // Booked with the number written differently: still recognised.
    await request(app)
      .post('/api/bookings')
      .send({ ...bookingDetails, phone: '+8801766000002', startsAt: slot });

    const { agent } = await signedIn('viewer');
    expect((await agent.get('/api/unfinished-bookings')).body.total).toBe(0);
    // Later typing in the same form doesn't put them back.
    const doc = await collections.unfinishedBookings().findOne({ visitorId });
    await saveDraft({ id: doc!._id, visitorId, phone: '01766-000002', name: 'Lima K' });
    expect((await agent.get('/api/unfinished-bookings')).body.total).toBe(0);
  });

  it('adds one to the leads, or points to the lead that already has the number', async () => {
    const { agent } = await signedIn('member');
    const id = randomUUID();
    await saveDraft({ id, phone: '01766-000003', name: 'Rafi', website: 'rafi.shop' });
    const added = await agent.post(`/api/unfinished-bookings/${id}/add-to-leads`);
    expect(added.status).toBe(200);
    const lead = await collections.leads().findOne({ phoneKey: '1766000003' });
    expect(lead).toMatchObject({
      name: 'Rafi',
      website: 'rafi.shop',
      tags: ['unfinished booking'],
    });
    expect(added.body.leadId).toBe(lead!._id.toHexString());

    // The same person again: no duplicate lead, and the list shows who they are.
    const again = randomUUID();
    await saveDraft({ id: again, phone: '017 6600 0003' });
    const list = await agent.get('/api/unfinished-bookings');
    expect(list.body.items[0].existingLead).toEqual({ id: added.body.leadId, name: 'Rafi' });
    await agent.post(`/api/unfinished-bookings/${again}/add-to-leads`);
    expect(await collections.leads().countDocuments({ phoneKey: '1766000003' })).toBe(1);
  });

  it('lets members remove entries, and viewers only look', async () => {
    const id = randomUUID();
    await saveDraft({ id, phone: '01766-000004' });
    const { agent: viewer } = await signedIn('viewer');
    expect((await viewer.delete(`/api/unfinished-bookings/${id}`)).status).toBe(403);
    const { agent: member } = await signedIn('member');
    expect((await member.delete(`/api/unfinished-bookings/${id}`)).status).toBe(204);
    expect((await member.get('/api/unfinished-bookings')).body.total).toBe(0);
  });

  it('searches, filters by date and by calls, and carries calls over to the lead', async () => {
    const id = randomUUID();
    await saveDraft({ id, phone: '01766-000020', name: 'Shuvo', businessName: 'Shuvo Fashion' });
    await saveDraft({ id: randomUUID(), phone: '01766-000021', name: 'Mitu' });
    const { agent } = await signedIn('member');

    expect((await agent.get('/api/unfinished-bookings?q=fashion')).body.total).toBe(1);
    expect((await agent.get('/api/unfinished-bookings?q=000021')).body.items[0].name).toBe('Mitu');
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect((await agent.get(`/api/unfinished-bookings?from=${tomorrow}`)).body.total).toBe(0);

    const call = await agent
      .post(`/api/unfinished-bookings/${id}/calls`)
      .send({ outcome: 'no_answer', note: 'Try evening' });
    expect(call.status).toBe(204);
    expect(
      (await agent.post(`/api/unfinished-bookings/${id}/calls`).send({ outcome: 'other' })).status,
    ).toBe(400);
    const called = await agent.get('/api/unfinished-bookings?called=yes');
    expect(called.body.items).toHaveLength(1);
    expect(called.body.items[0].calls[0]).toMatchObject({
      outcome: 'no_answer',
      note: 'Try evening',
    });
    expect((await agent.get('/api/unfinished-bookings?called=no')).body.items[0].name).toBe('Mitu');

    const { body } = await agent.post(`/api/unfinished-bookings/${id}/add-to-leads`);
    const activity = await collections.activities().findOne({ type: 'call', body: /Try evening/ });
    expect(activity?.leadId.toHexString()).toBe(body.leadId);
  });
});

describe('Growth Starter offer', () => {
  const draft = (id: string, extra = {}) => ({
    id,
    name: 'Rahim',
    phone: '01766-000050',
    businessName: 'Rahim Fashion',
    website: 'facebook.com/rahim',
    monthlySales: '2 lac',
    attempted: true,
    history: [
      {
        field: 'monthlySales',
        value: '2 lac',
        at: new Date().toISOString(),
        done: true,
        pressed: true,
      },
    ],
    ...extra,
  });
  const choose = (body: object) =>
    request(app).post('/api/booking-drafts/offer').set('User-Agent', BROWSER).send(body);

  it('lists who saw the offer and what they pressed, and alerts the team once', async () => {
    const notify = vi.spyOn(devicesService, 'notifyGrowthLead').mockResolvedValue();
    const seen = randomUUID();
    await saveDraft(draft(seen, { offerShown: true }));
    const keen = randomUUID();
    await saveDraft(draft(keen, { offerShown: true, phone: '01766-000051' }));
    expect((await choose({ draft: draft(keen), choice: 'interested' })).status).toBe(204);
    await choose({ draft: draft(keen), choice: 'interested' });
    // Pressed without an earlier save: still saved.
    const broke = randomUUID();
    await choose({ draft: draft(broke, { phone: '01766-000052' }), choice: 'budget_low' });
    expect((await choose({ draft: draft(randomUUID()), choice: 'maybe' })).status).toBe(400);

    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ id: keen, name: 'Rahim' }));
    notify.mockRestore();

    const { agent } = await signedIn('viewer');
    const { body } = await agent.get('/api/unfinished-bookings');
    const byId = new Map(body.items.map((i: { id: string }) => [i.id, i]));
    expect(byId.get(seen)).toMatchObject({
      lowSales: true,
      offer: { choice: null, choiceAt: null },
    });
    expect(byId.get(keen)).toMatchObject({ offer: { choice: 'interested' } });
    expect(byId.get(broke)).toMatchObject({ offer: { choice: 'budget_low' } });
  });

  it('leaves people who never saw it without an offer', async () => {
    const id = randomUUID();
    await saveDraft(draft(id));
    const { agent } = await signedIn('viewer');
    const { body } = await agent.get('/api/unfinished-bookings');
    expect(body.items[0]).toMatchObject({ id, offer: null });
  });
});

describe('Under 4 lac pipeline', () => {
  const entry = async (phone: string) => {
    const id = randomUUID();
    await saveDraft({
      id,
      name: 'Nusrat',
      phone,
      businessName: 'Glow Skin',
      monthlySales: '2 lac',
      offerShown: true,
      history: [
        {
          field: 'monthlySales',
          value: '2 lac',
          at: new Date().toISOString(),
          done: true,
          pressed: true,
        },
      ],
    });
    return id;
  };
  const item = async (agent: ReturnType<typeof request.agent>, id: string) =>
    (await agent.get('/api/unfinished-bookings')).body.items.find(
      (i: { id: string }) => i.id === id,
    );

  afterEach(async () => {
    await Promise.all([
      collections.leads().deleteMany({ phoneKey: /^0176600009/ }),
      collections.payments().deleteMany({}),
    ]);
  });

  it('books a meeting: they become a Growth Starter lead with it on the calendar', async () => {
    const id = await entry('01766-000091');
    const { agent } = await signedIn('member');
    await agent
      .post(`/api/unfinished-bookings/${id}/calls`)
      .send({ outcome: 'connected', note: 'keen' });
    const startsAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const res = await agent.post(`/api/unfinished-bookings/${id}/meeting`).send({ startsAt });
    expect(res.status).toBe(200);

    const it = await item(agent, id);
    expect(it).toMatchObject({
      leadId: res.body.leadId,
      growth: { stage: 'meeting', meetingAt: startsAt },
    });
    const lead = await collections
      .leads()
      .findOne({ _id: new ObjectId(res.body.leadId as string) });
    expect(lead?.tags).toContain('Growth Starter');
    expect(
      await collections.meetings().countDocuments({ leadId: lead!._id, status: 'scheduled' }),
    ).toBe(1);
    // The call made before they were a lead is on its timeline.
    const calls = await collections
      .activities()
      .countDocuments({ leadId: lead!._id, type: 'call' });
    expect(calls).toBeGreaterThan(0);
  });

  it('ready to pay, then paid once a payment from them is confirmed; or not interested', async () => {
    const id = await entry('01766-000092');
    const { agent } = await signedIn('member');
    const ready = await agent
      .post(`/api/unfinished-bookings/${id}/stage`)
      .send({ stage: 'payment' });
    expect(ready.status).toBe(200);
    expect((await item(agent, id)).growth.stage).toBe('payment');

    const { agent: accounts } = await signedIn('accountant');
    const link = await accounts
      .post('/api/accounts/links')
      .send({ leadId: ready.body.leadId, purpose: 'advance_monthly', amount: 8000 });
    expect(link.status).toBe(201);
    expect((await item(agent, id)).growth.stage).toBe('payment');
    await collections
      .payments()
      .updateOne({ _id: new ObjectId(link.body.id) }, { $set: { status: 'paid' } });
    expect((await item(agent, id)).growth.stage).toBe('paid');

    const other = await entry('01766-000093');
    await agent.post(`/api/unfinished-bookings/${other}/stage`).send({ stage: 'lost' });
    expect((await item(agent, other)).growth.stage).toBe('lost');
    await agent.post(`/api/unfinished-bookings/${other}/stage`).send({ stage: null });
    expect((await item(agent, other)).growth).toBeNull();

    const { agent: viewer } = await signedIn('viewer');
    expect(
      (await viewer.post(`/api/unfinished-bookings/${other}/stage`).send({ stage: 'lost' })).status,
    ).toBe(403);
  });
});

describe('Growth Starter meetings have their own calendar', () => {
  it('never blocks a website booking time, and is listed apart with its host', async () => {
    const id = randomUUID();
    await saveDraft({
      id,
      name: 'Tania',
      phone: '01766-000095',
      businessName: 'Tania Bags',
      monthlySales: '1 lac',
      offerShown: true,
      history: [
        {
          field: 'monthlySales',
          value: '1 lac',
          at: new Date().toISOString(),
          done: true,
          pressed: true,
        },
      ],
    });
    const slot = (await openSlots()).at(-2)!;
    const { agent, user } = await signedIn('member');
    const res = await agent.post(`/api/unfinished-bookings/${id}/meeting`).send({ startsAt: slot });
    expect(res.status).toBe(200);

    // The website still offers that time, and someone can book it.
    expect(await openSlots()).toContain(slot);
    const booked = await request(app)
      .post('/api/bookings')
      .send({ ...bookingDetails, phone: '01766-000096', startsAt: slot });
    expect(booked.status).toBe(201);

    const growth = (await agent.get('/api/meetings?calendar=growth')).body.filter(
      (m: { leadId: string }) => m.leadId === res.body.leadId,
    );
    expect(growth).toHaveLength(1);
    expect(growth[0]).toMatchObject({
      type: 'growth',
      calendar: 'growth',
      host: { id: user._id.toHexString() },
      lead: { stage: 'growth_starter' },
    });
    const main = (await agent.get('/api/meetings?calendar=main')).body;
    expect(main.some((m: { type: string }) => m.type === 'growth')).toBe(false);

    const lead = await collections
      .leads()
      .findOne({ _id: new ObjectId(res.body.leadId as string) });
    expect(lead).toMatchObject({ stage: 'growth_starter', assigneeId: user._id });
    await collections.meetings().deleteMany({ leadId: { $in: [lead!._id] } });
    await collections.leads().deleteMany({ phoneKey: { $in: [lead!.phoneKey] } });
  });
});
