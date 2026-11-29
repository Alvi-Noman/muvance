import { Router } from 'express';
import { loginSchema } from '@muvance/shared';
import { z } from 'zod';
import { env } from '@/config/env';
import type { UserDoc } from '@/db/types';
import { currentUser } from '@/middlewares/auth';
import { bearerToken, requireBrowserSession } from '@/middlewares/browser-auth';
import { loginLimiter } from '@/middlewares/rate-limit';
import { validateBody } from '@/middlewares/validate';
import { toMeDto } from '@/modules/team/team.mappers';
import { HttpError } from '@/utils/http-error';
import { mailboxOf } from './account';
import { authService } from './auth.service';
import { launcherAppsFor } from './launcher';
import { SESSION_COOKIE, sessionsService } from './sessions.service';

/**
 * Muvance Browser sign-in. The desktop browser requires a Muvance account: it signs in here,
 * keeps the token encrypted on the PC, and checks it at every start. "Sign out everywhere" and
 * disabling the person (People page) end these sign-ins too.
 */
export const browserAuthRouter = Router();

const browserLoginSchema = loginSchema.extend({
  /** The PC's name, shown to the person in their list of sign-ins. */
  device: z.string().trim().max(100).optional(),
});

const meOf = async (user: UserDoc) => toMeDto(user, await mailboxOf(user));

browserAuthRouter.post(
  '/login',
  loginLimiter,
  validateBody(browserLoginSchema),
  async (req, res) => {
    const input = req.body as z.infer<typeof browserLoginSchema>;
    const user = await authService.verifyLogin(input);
    const { token, expiresAt } = await sessionsService.createBrowser(
      user,
      req,
      input.device || 'Windows PC',
      input.password,
    );
    res.json({ token, expiresAt, me: await meOf(user) });
  },
);

browserAuthRouter.get('/me', requireBrowserSession, async (req, res) => {
  res.json(await meOf(currentUser(req)));
});

/**
 * Single sign-on: a web session (the same cookie every Muvance app uses) for the browser to keep
 * in its own cookie jar. Not while the account is still on a starting password.
 */
browserAuthRouter.post('/web-session', requireBrowserSession, async (req, res) => {
  if (currentUser(req).mustChangePassword) {
    throw HttpError.forbidden('Create your own password to continue.');
  }
  const created = await sessionsService.createWebFromBrowser(req.browserSession!.id, req);
  if (!created) throw HttpError.unauthorized();
  res.json({
    name: SESSION_COOKIE,
    value: created.token,
    expiresAt: created.expiresAt,
    /** The cookie's domain (e.g. "muvance.com"), or null for host-only (local development). */
    domain: env.COOKIE_DOMAIN ?? null,
  });
});

/** The Muvance tools this person can use, for the browser's home page. */
browserAuthRouter.get('/apps', requireBrowserSession, (req, res) => {
  res.json(launcherAppsFor(currentUser(req)));
});

browserAuthRouter.post('/logout', async (req, res) => {
  await sessionsService.destroyBrowser(bearerToken(req));
  res.status(204).end();
});
