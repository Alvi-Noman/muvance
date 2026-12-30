import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  createPaymentLinkSchema,
  createTransactionSchema,
  openPaymentSchema,
  payLinkSchema,
  paymentListQuerySchema,
  paymentSettingsSchema,
  updatePaymentSchema,
} from '@muvance/shared';
import { isTest } from '@/config/env';
import { currentUser, requireApp, requirePermission } from '@/middlewares/auth';
import { validateBody, validateQuery } from '@/middlewares/validate';
import { HttpError } from '@/utils/http-error';
import { paymentsService } from './payments.service';

const UTF8_BOM = String.fromCharCode(0xfeff);

const tokenOf = (raw: unknown) => {
  const token = String(raw ?? '');
  if (!/^[A-Za-z0-9]{10,40}$/.test(token)) {
    throw HttpError.notFound('This payment link is not valid. Ask Muvance for a new one.');
  }
  return token;
};

/** Paying: a few tries per hour is plenty, and it keeps fake payments out of Accounts. */
const payLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { message: 'Too many attempts. Please wait a few minutes and try again.' } },
  skip: () => isTest,
});

/** Public: pay.muvance.com. */
export const payRouter = Router();

payRouter.get('/config', async (_req, res) => {
  res.json(await paymentsService.config());
});

payRouter.get('/qr', async (_req, res) => {
  const { type, data } = await paymentsService.qrImage();
  res.type(type).set('Cache-Control', 'public, max-age=86400').send(data);
});

payRouter.post('/', payLimiter, validateBody(openPaymentSchema), async (req, res) => {
  res.status(201).json(await paymentsService.payOpen(req.body));
});

payRouter.get('/:token', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await paymentsService.getPublic(tokenOf(req.params.token)));
});

payRouter.post('/:token/pay', payLimiter, validateBody(payLinkSchema), async (req, res) => {
  res.json(await paymentsService.payLink(tokenOf(req.params.token), req.body));
});

/** Admin: Accounts. Mounted behind `requireAuth`. */
export const accountsRouter = Router();

/** The two link routes are open to every Muvance account. Everything else needs the Admin CRM. */
const isLinkRoute = (method: string, path: string) =>
  (method === 'POST' && path === '/links') || (method === 'GET' && path === '/my-links');
accountsRouter.use((req, res, next) =>
  isLinkRoute(req.method, req.path) ? next() : requireApp('admin')(req, res, next),
);
const canRead = requirePermission('accounts:read');
const canWrite = requirePermission('accounts:write');

accountsRouter.get(
  '/payments',
  canRead,
  validateQuery(paymentListQuerySchema),
  async (_req, res) => {
    res.json(await paymentsService.list(res.locals.query));
  },
);

accountsRouter.get(
  '/payments/export.csv',
  canRead,
  validateQuery(paymentListQuerySchema),
  async (_req, res) => {
    const csv = await paymentsService.exportCsv(res.locals.query);
    const date = new Date().toISOString().slice(0, 10);
    res
      .type('text/csv; charset=utf-8')
      .attachment(`muvance-accounts-${date}.csv`)
      .send(UTF8_BOM + csv);
  },
);

accountsRouter.get('/payments/:id/duplicates', canRead, async (req, res) => {
  res.json(await paymentsService.duplicates(String(req.params.id)));
});

/** Every role has this; what they see without accounts:read is only their own links. */
const canLink = requirePermission('payments:link');

accountsRouter.post('/links', canLink, validateBody(createPaymentLinkSchema), async (req, res) => {
  res.status(201).json(await paymentsService.createLink(req.body, currentUser(req)));
});

/** The links the signed-in person made, optionally for one lead. */
accountsRouter.get('/my-links', canLink, async (req, res) => {
  const leadId = typeof req.query.leadId === 'string' ? req.query.leadId : undefined;
  res.json({ items: await paymentsService.myLinks(currentUser(req), leadId) });
});

accountsRouter.post(
  '/payments',
  canWrite,
  validateBody(createTransactionSchema),
  async (req, res) => {
    res.status(201).json(await paymentsService.createTransaction(req.body, currentUser(req)));
  },
);

accountsRouter.patch(
  '/payments/:id',
  canWrite,
  validateBody(updatePaymentSchema),
  async (req, res) => {
    res.json(await paymentsService.update(String(req.params.id), req.body, currentUser(req)));
  },
);

accountsRouter.delete('/payments/:id', canWrite, async (req, res) => {
  await paymentsService.remove(String(req.params.id), currentUser(req));
  res.status(204).end();
});

accountsRouter.get('/settings', canRead, async (_req, res) => {
  res.json(await paymentsService.settings());
});

/** Where the money goes: owners and admins only. */
accountsRouter.put(
  '/settings',
  requirePermission('settings:manage'),
  validateBody(paymentSettingsSchema),
  async (req, res) => {
    res.json(await paymentsService.saveSettings(req.body, currentUser(req)));
  },
);
