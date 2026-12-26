import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  clientIdSchema,
  growthMeetingSchema,
  growthStageSchema,
  logUnfinishedCallSchema,
  offerChoiceInputSchema,
  unfinishedBookingInputSchema,
  unfinishedListQuerySchema,
  type OfferChoiceData,
} from '@muvance/shared';
import { isTest } from '@/config/env';
import { currentUser, requirePermission } from '@/middlewares/auth';
import { validateBody, validateQuery } from '@/middlewares/validate';
import { devicesService } from '@/modules/devices/devices.service';
import { metaService } from '@/modules/meta/meta.service';
import { isBot } from '@/modules/recordings/recordings.service';
import { HttpError } from '@/utils/http-error';
import { unfinishedService } from './unfinished.service';

const draftId = (raw: unknown) => {
  const parsed = clientIdSchema.safeParse(raw);
  if (!parsed.success) throw HttpError.notFound('That unfinished booking is no longer on the list');
  return parsed.data;
};

/** Public: the booking form saves what's typed as it goes. */
export const unfinishedUploadRouter = Router();
unfinishedUploadRouter.post(
  '/',
  rateLimit({
    windowMs: 10 * 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => isTest,
  }),
  validateBody(unfinishedBookingInputSchema),
  async (req, res) => {
    if (!isBot(req.get('user-agent'))) await unfinishedService.save(req.body);
    res.status(204).end();
  },
);

/** Public: they pressed a button on the Growth Starter offer the form shows under 4 lac. */
unfinishedUploadRouter.post(
  '/offer',
  rateLimit({
    windowMs: 10 * 60_000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => isTest,
  }),
  validateBody(offerChoiceInputSchema),
  async (req, res) => {
    const input = req.body as OfferChoiceData;
    if (!isBot(req.get('user-agent')) && (await unfinishedService.chooseOffer(input))) {
      // Not awaited: the visitor shouldn't wait on Meta or the phones.
      void metaService.trackGrowthLead(req, input);
      void devicesService.notifyGrowthLead({
        id: input.draft.id,
        name: input.draft.name,
        businessName: input.draft.businessName,
        monthlySales: input.draft.monthlySales,
      });
    }
    res.status(204).end();
  },
);

/** Admin. Mounted behind `requireAuth`. */
export const unfinishedRouter = Router();

unfinishedRouter.get(
  '/',
  requirePermission('leads:read'),
  validateQuery(unfinishedListQuerySchema),
  async (_req, res) => {
    res.json(await unfinishedService.list(res.locals.query));
  },
);

unfinishedRouter.post(
  '/:id/calls',
  requirePermission('leads:write'),
  validateBody(logUnfinishedCallSchema),
  async (req, res) => {
    await unfinishedService.logCall(draftId(req.params.id), req.body, currentUser(req));
    res.status(204).end();
  },
);

/** Under 4 lac: book a meeting with them (makes them a lead). */
unfinishedRouter.post(
  '/:id/meeting',
  requirePermission('leads:write'),
  validateBody(growthMeetingSchema),
  async (req, res) => {
    res.json(
      await unfinishedService.scheduleGrowthMeeting(
        draftId(req.params.id),
        req.body,
        currentUser(req),
      ),
    );
  },
);

/** Under 4 lac: ready to pay, not interested, or back to "to call". */
unfinishedRouter.post(
  '/:id/stage',
  requirePermission('leads:write'),
  validateBody(growthStageSchema),
  async (req, res) => {
    res.json(
      await unfinishedService.setGrowthStage(draftId(req.params.id), req.body, currentUser(req)),
    );
  },
);

unfinishedRouter.post('/:id/add-to-leads', requirePermission('leads:write'), async (req, res) => {
  res.json(await unfinishedService.addToLeads(draftId(req.params.id), currentUser(req)));
});

unfinishedRouter.delete('/:id', requirePermission('leads:write'), async (req, res) => {
  await unfinishedService.remove(draftId(req.params.id));
  res.status(204).end();
});
