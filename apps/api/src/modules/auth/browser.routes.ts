import { Router, type Request } from 'express';
import { loginSchema } from '@muvance/shared';
import { z } from 'zod';
import type { UserDoc } from '@/db/types';
import { loginLimiter } from '@/middlewares/rate-limit';
import { validateBody } from '@/middlewares/validate';
import { toMeDto } from '@/modules/team/team.mappers';
import { HttpError } from '@/utils/http-error';
import { mailboxOf } from './account';
import { authService } from './auth.service';
import { sessionsService } from './sessions.service';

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

function bearer(req: Request): string {
  const header = req.get('authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(header);
  if (!match) throw HttpError.unauthorized();
  return match[1]!;
}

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
    );
    res.json({ token, expiresAt, me: await meOf(user) });
  },
);

browserAuthRouter.get('/me', async (req, res) => {
  const found = await sessionsService.resolveBrowser(bearer(req));
  if (!found) throw HttpError.unauthorized('You were signed out. Please sign in again.');
  res.json(await meOf(found.user));
});

browserAuthRouter.post('/logout', async (req, res) => {
  await sessionsService.destroyBrowser(bearer(req));
  res.status(204).end();
});
