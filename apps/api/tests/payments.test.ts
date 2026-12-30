import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { collections } from '@/db/client';
import { app, signedIn } from './helpers';

afterEach(async () => {
  await Promise.all([
    collections.payments().deleteMany({}),
    collections.paymentSettings().deleteMany({}),
    collections.leads().deleteMany({}),
    collections.counters().deleteMany({}),
  ]);
});

async function makeLead(agent: ReturnType<typeof request.agent>) {
  const res = await agent
    .post('/api/leads')
    .send({ name: 'Rahim', phone: '01711-000111', businessName: 'Rahim Fashion' });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

describe('payments', () => {
  it('a link: the client pays, the team confirms, the lead gets it on its timeline', async () => {
    const { agent: owner } = await signedIn('owner');
    const leadId = await makeLead(owner);
    const { agent } = await signedIn('accountant');

    const link = await agent
      .post('/api/accounts/links')
      .send({ leadId, purpose: 'monthly_service_fee', detail: 'December', amount: 15000 });
    expect(link.status).toBe(201);
    expect(link.body).toMatchObject({
      ref: 'MVP-1001',
      status: 'requested',
      amount: 15000,
      client: { leadId, name: 'Rahim', businessName: 'Rahim Fashion' },
    });
    expect(link.body.url).toMatch(/\/p\/[A-Za-z0-9]{14}$/);

    // The client's page shows what it's for, and how to pay.
    const page = await request(app).get(`/api/pay/${link.body.token}`);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ clientName: 'Rahim', amount: 15000, status: 'requested' });
    expect(page.body.methods.qr.accountName).toBe('Md. Israfil Alam');
    expect(page.body).not.toHaveProperty('note');

    const paid = await request(app)
      .post(`/api/pay/${link.body.token}/pay`)
      .send({ method: 'bangla_qr', trxId: 'NRB123456', note: 'Paid from my DBBL app' });
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('submitted');
    // Twice is refused.
    expect(
      (
        await request(app)
          .post(`/api/pay/${link.body.token}/pay`)
          .send({ method: 'bangla_qr', trxId: 'NRB123456' })
      ).status,
    ).toBe(409);

    const toConfirm = await agent.get('/api/accounts/payments?view=to_confirm');
    expect(toConfirm.body.total).toBe(1);
    expect(toConfirm.body.summary.toConfirm).toEqual({ amount: 15000, count: 1 });

    const confirmed = await agent
      .patch(`/api/accounts/payments/${link.body.id}`)
      .send({ action: 'confirm' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toMatchObject({ status: 'paid', confirmedBy: 'accountant user' });
    expect((await request(app).get(`/api/pay/${link.body.token}`)).body.status).toBe('paid');

    const received = await agent.get('/api/accounts/payments?view=received');
    expect(received.body.summary.received).toEqual({ amount: 15000, count: 1 });
    const activity = await collections.activities().findOne({ body: /Payment received/ });
    expect(activity?.leadId.toHexString()).toBe(leadId);
  });

  it('the open page: matched to the client by phone number', async () => {
    const { agent: owner } = await signedIn('owner');
    const leadId = await makeLead(owner);
    const res = await request(app).post('/api/pay').send({
      phone: '+880 1711 000111',
      name: 'Rahim B.',
      purpose: 'dollar_topup',
      amount: '5000',
      method: 'bangla_qr',
      trxId: 'ABC12345',
    });
    expect(res.status).toBe(201);
    const { body } = await owner.get('/api/accounts/payments');
    expect(body.items[0]).toMatchObject({
      source: 'page',
      status: 'submitted',
      amount: 5000,
      client: { leadId, name: 'Rahim B.' },
    });

    // "Others" needs a word on what it's for.
    const other = await request(app).post('/api/pay').send({
      phone: '01800-000000',
      name: 'Someone',
      purpose: 'other',
      amount: 100,
      method: 'bangla_qr',
      trxId: 'XYZ98765',
    });
    expect(other.status).toBe(400);
  });

  it('a link can leave the amount to the client; rejecting lets them try again', async () => {
    const { agent } = await signedIn('admin');
    const link = await agent.post('/api/accounts/links').send({
      client: { name: 'Karim', phone: '01922-333444' },
      purpose: 'video_production',
    });
    expect(link.body.amount).toBeNull();
    const token = link.body.token as string;
    expect(
      (await request(app).post(`/api/pay/${token}/pay`).send({ method: 'bank', trxId: 'TRX0001' }))
        .status,
    ).toBe(400);
    await request(app)
      .post(`/api/pay/${token}/pay`)
      .send({ method: 'bangla_qr', trxId: 'TRX0001', amount: 8000 });
    const rejected = await agent
      .patch(`/api/accounts/payments/${link.body.id}`)
      .send({ action: 'reject', rejectReason: 'Not in the bank' });
    expect(rejected.body.status).toBe('rejected');
    expect((await request(app).get(`/api/pay/${token}`)).body.rejectReason).toBe('Not in the bank');
    const again = await request(app)
      .post(`/api/pay/${token}/pay`)
      .send({ method: 'bangla_qr', trxId: 'TRX0002' });
    expect(again.body.status).toBe('submitted');
  });

  it('transactions by hand, money out, search, dates and export', async () => {
    const { agent } = await signedIn('accountant');
    await agent.post('/api/accounts/payments').send({
      direction: 'in',
      client: { name: 'Cash client' },
      purpose: 'graphic_design',
      amount: 3000,
      method: 'cash',
      date: '2026-12-01T06:00:00.000Z',
    });
    await agent.post('/api/accounts/payments').send({
      direction: 'out',
      purpose: 'other',
      detail: 'Office internet',
      amount: 1200,
      method: 'bkash',
      date: '2026-12-02T06:00:00.000Z',
    });
    const all = await agent.get('/api/accounts/payments');
    expect(all.body.summary).toMatchObject({
      received: { amount: 3000, count: 1 },
      spent: { amount: 1200, count: 1 },
    });
    expect((await agent.get('/api/accounts/payments?view=out')).body.items[0].detail).toBe(
      'Office internet',
    );
    expect((await agent.get('/api/accounts/payments?q=internet')).body.total).toBe(1);
    expect((await agent.get('/api/accounts/payments?q=MVP-1001')).body.total).toBe(1);
    const dec2 = await agent.get(
      '/api/accounts/payments?from=2026-12-02T00:00:00.000Z&to=2026-12-03T00:00:00.000Z',
    );
    expect(dec2.body.total).toBe(1);
    const csv = await agent.get('/api/accounts/payments/export.csv');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('Office internet');
    // Money out has no client page.
    const out = (await agent.get('/api/accounts/payments?view=out')).body.items[0];
    expect((await request(app).get(`/api/pay/${out.token}`)).status).toBe(404);
  });

  it('roles: members see nothing; accountants can’t delete paid ones or change where money goes', async () => {
    const { agent: member } = await signedIn('member');
    expect((await member.get('/api/accounts/payments')).status).toBe(403);

    const { agent } = await signedIn('accountant');
    const paid = await agent.post('/api/accounts/payments').send({
      direction: 'in',
      client: { name: 'X' },
      purpose: 'domain',
      amount: 1500,
      method: 'cash',
      date: new Date().toISOString(),
    });
    expect((await agent.delete(`/api/accounts/payments/${paid.body.id}`)).status).toBe(403);
    // Accountants can't change leads either.
    expect((await agent.post('/api/leads').send({ name: 'A', phone: '01711-999999' })).status).toBe(
      403,
    );

    const settings = {
      qr: { enabled: true, accountName: 'Muvance', bankName: 'NRB Bank' },
      bank: {
        enabled: true,
        bankName: 'City Bank',
        accountName: 'Muvance Digital',
        accountNo: '1234567890',
        branch: 'Gulshan',
        routingNo: '225261725',
      },
    };
    expect((await agent.put('/api/accounts/settings').send(settings)).status).toBe(403);
    const { agent: owner } = await signedIn('owner');
    expect((await owner.put('/api/accounts/settings').send(settings)).status).toBe(200);
    const config = await request(app).get('/api/pay/config');
    expect(config.body.methods.bank).toMatchObject({
      bankName: 'City Bank',
      accountNo: '1234567890',
    });
    expect((await owner.delete(`/api/accounts/payments/${paid.body.id}`)).status).toBe(204);
  });

  it('everyone can make payment links, and sees only their own without Accounts', async () => {
    const { agent: owner } = await signedIn('owner');
    const leadId = await makeLead(owner);
    const link = { leadId, purpose: 'trial_fee', amount: 2500 };
    await owner.post('/api/accounts/links').send({ ...link, amount: 9000 });

    for (const role of ['member', 'viewer'] as const) {
      const { agent } = await signedIn(role);
      const made = await agent.post('/api/accounts/links').send(link);
      expect(made.status).toBe(201);
      const mine = await agent.get(`/api/accounts/my-links?leadId=${leadId}`);
      expect(mine.body.items.map((p: { id: string }) => p.id)).toEqual([made.body.id]);
      // Still no Accounts, confirming or transactions.
      expect((await agent.get('/api/accounts/payments')).status).toBe(403);
      expect(
        (await agent.patch(`/api/accounts/payments/${made.body.id}`).send({ status: 'paid' }))
          .status,
      ).toBe(403);
    }
  });

  it('each document can be given to one person, by owners and admins only', async () => {
    const { agent: owner } = await signedIn('owner');
    const { agent: member, user } = await signedIn('member');
    const path = `/api/team/${user._id.toHexString()}`;
    const mine = async () => (await member.get('/api/auth/me')).body.permissions as string[];
    expect((await mine()).filter((p) => p.startsWith('documents:'))).toEqual([]);

    // Members can't give it to themselves.
    expect((await member.patch(path).send({ grants: ['documents:invoice'] })).status).toBe(403);
    // Someone who was given payment links before everyone had them can still be changed.
    await collections
      .users()
      .updateOne({ _id: user._id }, { $set: { grants: ['payments:link'] as never } });
    expect((await member.get('/api/auth/me')).body.grants).toEqual([]);

    const given = await owner
      .patch(path)
      .send({ grants: ['documents:invoice', 'documents:contract'] });
    expect(given.status).toBe(200);
    expect(given.body.grants).toEqual(['documents:invoice', 'documents:contract']);
    expect((await mine()).filter((p) => p.startsWith('documents:'))).toEqual([
      'documents:invoice',
      'documents:contract',
    ]);

    await owner.patch(path).send({ grants: [] });
    expect((await mine()).filter((p) => p.startsWith('documents:'))).toEqual([]);
    // Nothing that opens settings or accounts can be handed out this way.
    expect((await owner.patch(path).send({ grants: ['settings:manage'] })).status).toBe(400);
  });

  it('documents can be switched for admins too, but not for owners', async () => {
    const { agent: owner, user: ownerUser } = await signedIn('owner');
    const { agent: admin, user: adminUser } = await signedIn('admin');
    const { agent: admin2, user: admin2User } = await signedIn('admin');
    const path = (u: { _id: { toHexString(): string } }) => `/api/team/${u._id.toHexString()}`;
    const docs = async (a: typeof admin) =>
      ((await a.get('/api/auth/me')).body.permissions as string[]).filter((p) =>
        p.startsWith('documents:'),
      );
    expect(await docs(admin)).toHaveLength(4);

    const off = await owner.patch(path(adminUser)).send({ grants: ['documents:invoice'] });
    expect(off.body.grants).toEqual(['documents:invoice']);
    expect(await docs(admin)).toEqual(['documents:invoice']);

    // An admin can switch another admin's documents, but not their role, their own, or an owner's.
    const all = [...(await docs(admin2))];
    expect((await admin2.patch(path(adminUser)).send({ grants: all })).status).toBe(200);
    expect(await docs(admin)).toEqual(all);
    expect((await admin2.patch(path(adminUser)).send({ grants: [], role: 'viewer' })).status).toBe(
      403,
    );
    expect((await admin2.patch(path(admin2User)).send({ grants: [] })).status).toBe(400);
    expect((await admin2.patch(path(ownerUser)).send({ grants: [] })).status).toBe(403);

    // Made a member, an admin doesn't keep the documents that came with the role.
    await owner.patch(path(adminUser)).send({ role: 'member' });
    expect(await docs(admin)).toEqual([]);
  });

  it('without the Admin CRM: documents and own payment links, and nothing about leads', async () => {
    const { agent: owner } = await signedIn('owner');
    const leadId = await makeLead(owner);
    const { agent, user } = await signedIn('admin');
    const apps = { admin: false, mail: false, chat: true, meet: true };
    const path = `/api/team/${user._id.toHexString()}`;
    await owner.patch(path).send({ apps });
    const given = await owner.patch(path).send({ grants: ['documents:invoice'] });
    expect(given.body).toMatchObject({ grants: ['documents:invoice'], apps: { admin: false } });
    expect((await agent.get('/api/auth/me')).body.permissions).toContain('documents:invoice');

    const link = { purpose: 'trial_fee', amount: 2500 };
    const client = { name: 'Typed', phone: '01711-000111' };
    const made = await agent.post('/api/accounts/links').send({ ...link, client });
    expect(made.status).toBe(201);
    // The number belongs to a lead, but the lead's details don't come back.
    expect(made.body.client).toMatchObject({ name: 'Typed', businessName: '' });
    expect((await agent.get('/api/accounts/my-links')).body.items).toHaveLength(1);
    expect((await agent.post('/api/accounts/links').send({ ...link, leadId })).status).toBe(403);

    // Even with an admin's role, everything else stays closed.
    for (const url of [
      '/api/accounts/payments',
      '/api/accounts/settings',
      '/api/accounts/links/',
      '/api/leads',
      '/api/team',
    ]) {
      expect((await agent.get(url)).status).toBe(403);
    }
    const id = made.body.id as string;
    expect((await agent.patch(`/api/accounts/payments/${id}`).send({})).status).toBe(403);
    expect((await agent.delete(`/api/accounts/payments/${id}`)).status).toBe(403);
  });

  it('bKash and Nagad: shown when switched on, and only methods that are on can be used', async () => {
    const { agent: owner } = await signedIn('owner');
    const base = {
      qr: { enabled: true, accountName: 'Md. Israfil Alam', bankName: 'NRB Bank' },
      bank: { enabled: false },
      nagad: { enabled: false },
    };
    // A number that isn't 11 digits is refused.
    const bad = await owner
      .put('/api/accounts/settings')
      .send({ ...base, bkash: { enabled: true, number: '0171234', type: 'merchant' } });
    expect(bad.status).toBe(400);
    const ok = await owner.put('/api/accounts/settings').send({
      ...base,
      bkash: { enabled: true, number: '01712-345678', type: 'merchant', accountName: 'Muvance' },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.bkash).toMatchObject({ enabled: true, number: '01712345678' });

    const { body: config } = await request(app).get('/api/pay/config');
    expect(config.methods.bkash).toEqual({
      number: '01712345678',
      type: 'merchant',
      accountName: 'Muvance',
    });
    expect(config.methods.nagad).toBeNull();

    const pay = (method: string) =>
      request(app).post('/api/pay').send({
        phone: '01811-222333',
        name: 'Nadia',
        purpose: 'trial_fee',
        amount: 2500,
        method,
        trxId: 'BKX12345',
      });
    expect((await pay('nagad')).status).toBe(400);
    expect((await pay('bank')).status).toBe(400);
    expect((await pay('bkash')).status).toBe(201);
    const { body } = await owner.get('/api/accounts/payments');
    expect(body.items[0]).toMatchObject({ method: 'bkash', status: 'submitted' });
  });

  it('a bad link is a 404', async () => {
    expect((await request(app).get('/api/pay/nope')).status).toBe(404);
    expect((await request(app).get('/api/pay/abcdefghijklmn')).status).toBe(404);
  });
});
