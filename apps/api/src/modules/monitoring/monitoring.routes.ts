import { Router } from 'express';
import { monitoringSettingsSchema, workSegmentsUploadSchema } from '@muvance/shared';
import { z } from 'zod';
import { currentUser, requireAuth, requirePermission } from '@/middlewares/auth';
import { requireBrowserSession } from '@/middlewares/browser-auth';
import { validateBody } from '@/middlewares/validate';
import { monitoringService } from './monitoring.service';

/** Muvance Browser: its settings, and the activity it uploads (Bearer token). */
export const browserActivityRouter = Router();
browserActivityRouter.use(requireBrowserSession);

browserActivityRouter.get('/config', async (req, res) => {
  res.json(await monitoringService.browserConfig(currentUser(req)));
});

browserActivityRouter.post(
  '/segments',
  validateBody(workSegmentsUploadSchema),
  async (req, res) => {
    const { segments } = req.body as z.infer<typeof workSegmentsUploadSchema>;
    const stored = await monitoringService.ingest(
      currentUser(req),
      req.browserSession!.device,
      segments,
    );
    res.json({ stored });
  },
);

/** Admin → Activity: managers (activity:view) see everyone's work day and alerts. */
export const activityRouter = Router();
activityRouter.use(requireAuth, requirePermission('activity:view'));

activityRouter.get('/overview', async (req, res) => {
  res.json(await monitoringService.overview(req.query.day));
});

activityRouter.get('/people', async (_req, res) => {
  res.json(await monitoringService.people());
});

activityRouter.get('/people/:id', async (req, res) => {
  res.json(await monitoringService.person(String(req.params.id), req.query.day));
});

activityRouter.get('/alerts', async (req, res) => {
  res.json(await monitoringService.alerts(Number(req.query.limit) || 200));
});

const seenSchema = z.object({ ids: z.array(z.string()).max(500).nullable() });
activityRouter.post('/alerts/seen', validateBody(seenSchema), async (req, res) => {
  await monitoringService.markSeen((req.body as z.infer<typeof seenSchema>).ids);
  res.status(204).end();
});

activityRouter.get('/settings', async (_req, res) => {
  res.json(await monitoringService.getSettings());
});

activityRouter.put('/settings', validateBody(monitoringSettingsSchema), async (req, res) => {
  res.json(await monitoringService.updateSettings(req.body, currentUser(req)));
});
