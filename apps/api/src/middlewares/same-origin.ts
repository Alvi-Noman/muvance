import type { RequestHandler } from 'express';
import { muvanceExtensionId } from '@muvance/shared';
import { env, isProduction } from '@/config/env';
import { HttpError } from '@/utils/http-error';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const allowedOrigins = new Set([
  ...env.CORS_ORIGIN.split(','),
  new URL(env.ADMIN_URL).origin,
  new URL(env.MEET_URL).origin,
  new URL(env.CHAT_URL).origin,
  new URL(env.ACCOUNTS_URL).origin,
  new URL(env.TODO_URL).origin,
  new URL(env.ACADEMY_URL).origin,
]);

const extensionOrigin = `chrome-extension://${muvanceExtensionId}`;
/** The routes Muvance Browser and the Muvance extension use: a password or Bearer token, no cookie. */
const browserRoutes = /^\/(auth|activity)\/browser\//;

/**
 * CSRF defence in depth (on top of SameSite=Strict cookies): state-changing requests that
 * carry an Origin header must come from our own site, the admin app or an allowed origin.
 */
export const sameOrigin: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // Non-browser clients (curl, server-to-server) send no Origin.

  if (origin === extensionOrigin && browserRoutes.test(req.path)) return next();

  const host = req.get('x-forwarded-host') ?? req.get('host');
  const sameHost = host && new URL(origin).host === host;
  // On a developer's machine every app is a localhost port.
  const local = !isProduction && ['localhost', '127.0.0.1'].includes(new URL(origin).hostname);
  if (sameHost || local || allowedOrigins.has(origin)) return next();
  next(HttpError.forbidden('Cross-site request blocked'));
};
