import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { Availability, LeadListDto } from '@muvance/shared';
import { collections } from '@/db/client';
import { app, bookingDetails, openSlots, signedIn } from './helpers';

const details = {
  name: 'Rima Akter',
  businessName: 'Rima Boutique',
  phone: '01711-000001',
  reference: 'https://webfolio.muvance.com/alna/index.html',
  timeZone: 'Asia/Dhaka',
};
const webfolioTimes = async () =>
  (await request(app).get('/api/webfolio/availability')).body as Availability;
const book = (body: object) => request(app).post('/api/webfolio/bookings').send(body);
const leadOf = (phoneKey: string) => collections.leads().findOne({ phoneKey });

describe('booking a call on Webfolio', () => {
  it('makes a 10k Website lead, on its own calendar and list', async () => {
    const [slot] = (await webfolioTimes()).slots;
    expect((await book({ ...details, startsAt: slot })).status).toBe(201);
    const after = await webfolioTimes();
    expect(after.slots).not.toContain(slot);
    expect(after.bookedSlots).toContain(slot);
    // Muvance's own booking times aren't affected.
    expect(await openSlots()).toContain(slot);

    const lead = await leadOf('1711000001');
    expect(lead).toMatchObject({
      name: 'Rima Akter',
      businessName: 'Rima Boutique',
      stage: 'website_lead',
      source: 'webfolio',
      nextMeetingType: 'webfolio',
      webfolio: { reference: details.reference },
    });

    const { agent } = await signedIn('member');
    const list = async (query: object) =>
      ((await agent.get('/api/leads').query(query)).body as LeadListDto).items.map((l) => l.phone);
    expect(await list({ list: 'webfolio', excludeLost: 'true' })).toEqual([details.phone]);
    expect(await list({ excludeLost: 'true' })).not.toContain(details.phone);
    expect(await list({ q: 'Rima' })).toEqual([details.phone]);

    const calendar = async (name: string) =>
      (await agent.get('/api/meetings').query({ range: 'upcoming', calendar: name })).body.length;
    expect(await calendar('webfolio')).toBe(1);
    expect(await calendar('main')).toBe(0);
    const dashboard = (await agent.get('/api/dashboard')).body;
    expect(dashboard.totals).toMatchObject({ leads: 0, upcomingMeetings: 0, noNextStep: 0 });
    expect(dashboard.byStage.website_lead).toBe(1);

    // Sold: stays on this list, out of the main clients and rates.
    const id = lead!._id.toHexString();
    expect((await agent.patch(`/api/leads/${id}`).send({ stage: 'won' })).body.track).toBeNull();
    expect(await list({ list: 'webfolio', stage: 'won' })).toEqual([details.phone]);
    expect(await list({ stage: 'won' })).toEqual([]);
    expect((await agent.get('/api/dashboard')).body.totals).toMatchObject({
      clients: 0,
      closeRate: null,
    });
  });

  it('needs a name, business and phone; the reference is optional', async () => {
    const [slot] = (await webfolioTimes()).slots;
    for (const missing of ['name', 'businessName', 'phone']) {
      const res = await book({ ...details, [missing]: '', startsAt: slot });
      expect(res.status, missing).toBe(400);
    }
    const res = await book({
      ...details,
      phone: '01711000002',
      reference: undefined,
      startsAt: slot,
    });
    expect(res.status).toBe(201);
    expect((await leadOf('1711000002'))?.webfolio?.reference).toBe('');
  });

  it('never double-books a slot', async () => {
    const [slot] = (await webfolioTimes()).slots;
    const results = await Promise.all(
      [3, 4, 5].map((n) => book({ ...details, phone: `0171100000${n}`, startsAt: slot })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('keeps an existing lead as it is and lists it here too', async () => {
    const phone = '01711000006';
    const [main] = await openSlots();
    await request(app)
      .post('/api/bookings')
      .send({ ...bookingDetails, phone, startsAt: main });
    const [slot] = (await webfolioTimes()).slots;
    await book({ ...details, phone, startsAt: slot });
    expect(await leadOf('1711000006')).toMatchObject({
      name: bookingDetails.name,
      stage: 'discovery_booked',
      source: 'website',
      webfolio: { reference: details.reference },
    });
  });

  it('joins the main leads when they book a Muvance call later', async () => {
    const phone = '01711000007';
    const [slot] = (await webfolioTimes()).slots;
    await book({ ...details, phone, startsAt: slot });
    const [main] = await openSlots();
    await request(app)
      .post('/api/bookings')
      .send({ ...bookingDetails, phone, startsAt: main });
    expect(await leadOf('1711000007')).toMatchObject({
      stage: 'discovery_booked',
      source: 'website',
      webfolio: { reference: details.reference },
    });
  });
});
