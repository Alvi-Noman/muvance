import { Router } from 'express';
import { followUpListQuerySchema, updateFollowUpSchema } from '@muvance/shared';
import { currentUser, requirePermission } from '@/middlewares/auth';
import { validateBody, validateQuery } from '@/middlewares/validate';
import { followUpsService } from './followups.service';

/** Mounted behind `requireAuth`. Creating one is under /leads/:id/follow-ups. */
export const followUpsRouter = Router();

followUpsRouter.get(
  '/',
  requirePermission('leads:read'),
  validateQuery(followUpListQuerySchema),
  async (req, res) => {
    res.json(await followUpsService.list(res.locals.query, currentUser(req)));
  },
);

followUpsRouter.patch(
  '/:id',
  requirePermission('leads:write'),
  validateBody(updateFollowUpSchema),
  async (req, res) => {
    res.json(await followUpsService.update(String(req.params.id), req.body, currentUser(req)));
  },
);
