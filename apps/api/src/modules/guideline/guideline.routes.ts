import { Router } from 'express';
import {
  guidelineCheckoutSchema,
  guidelineMeetingSchema,
  guidelinePaySchema,
} from '@muvance/shared';
import { logger } from '@/lib/logger';
import { checkoutLimiter } from '@/middlewares/rate-limit';
import { validateBody } from '@/middlewares/validate';
import { recordingsService } from '@/modules/recordings/recordings.service';
import { guidelineService } from './guideline.service';

/** Public: the Growth Guideline checkout at muvance.com/guideline. */
export const guidelineRouter = Router();

guidelineRouter.post(
  '/checkout',
  checkoutLimiter,
  validateBody(guidelineCheckoutSchema),
  async (req, res) => {
    const { leadId, ...checkout } = await guidelineService.startCheckout(req.body);
    await recordingsService
      .linkToLead(leadId, req.body.visitorId, req.body.recordingId)
      .catch((error: unknown) => logger.warn({ err: error }, 'Could not link recordings to lead'));
    res.status(201).json(checkout);
  },
);

guidelineRouter.post(
  '/pay',
  checkoutLimiter,
  validateBody(guidelinePaySchema),
  async (req, res) => {
    await guidelineService.submitPayment(req.body);
    res.json({ ok: true });
  },
);

guidelineRouter.post(
  '/meeting',
  checkoutLimiter,
  validateBody(guidelineMeetingSchema),
  async (req, res) => {
    res.status(201).json(await guidelineService.bookIntake(req.body));
  },
);
