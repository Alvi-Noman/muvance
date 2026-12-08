import { Router } from 'express';
import { z } from 'zod';
import {
  todoActivityQuerySchema,
  type TodoActivityQuery,
  todoPushSubscriptionSchema,
  todoRoleSchema,
  todoSyncSchema,
} from '@muvance/shared';
import { currentUser } from '@/middlewares/auth';
import { validateBody, validateQuery } from '@/middlewares/validate';
import { HttpError } from '@/utils/http-error';
import { todoService } from './todo.service';

/** Muvance To-do (todo.muvance.com). Mounted behind `requireAuth`: every Muvance account has it. */
export const todoRouter = Router();

todoRouter.post('/sync', validateBody(todoSyncSchema), async (req, res) => {
  res.json(await todoService.sync(req.body, currentUser(req)));
});

todoRouter.post('/role', validateBody(todoRoleSchema), async (req, res) => {
  await todoService.setRole(req.body, currentUser(req));
  res.status(204).end();
});

// A BDE's follow-ups and calls for today, from the Admin CRM (read-only).
todoRouter.get('/crm', async (req, res) => {
  res.json(await todoService.crm(currentUser(req)));
});

// A reminder's "Done" / "Snooze 10 min", pressed while the app is closed.
todoRouter.post('/items/:id/:action', async (req, res) => {
  const { id, action } = req.params as { id: string; action: string };
  if (action !== 'done' && action !== 'snooze') throw HttpError.notFound('Not found');
  await todoService.remindAction(id, action, currentUser(req));
  res.status(204).end();
});

// What people did, day by day (tasks ticked off, CRM calls and notes).
todoRouter.get('/activity', validateQuery(todoActivityQuerySchema), async (req, res) => {
  res.json(await todoService.activity(res.locals.query as TodoActivityQuery, currentUser(req)));
});

todoRouter.get('/push/key', async (_req, res) => {
  res.json({ publicKey: await todoService.publicKey() });
});

todoRouter.post('/push/subscribe', validateBody(todoPushSubscriptionSchema), async (req, res) => {
  await todoService.subscribe(currentUser(req)._id, req.body);
  res.status(204).end();
});

// A POST, because the endpoint shouldn't end up in access logs as part of a URL.
todoRouter.post(
  '/push/unsubscribe',
  validateBody(z.object({ endpoint: z.string().max(2000) })),
  async (req, res) => {
    await todoService.unsubscribe(currentUser(req)._id, req.body.endpoint);
    res.status(204).end();
  },
);
