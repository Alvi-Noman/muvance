import type { Request, RequestHandler } from 'express';
import type { ObjectId } from 'mongodb';
import { sessionsService } from '@/modules/auth/sessions.service';
import { HttpError } from '@/utils/http-error';

declare module 'express-serve-static-core' {
  interface Request {
    /** The Muvance Browser sign-in behind this request. Set by `requireBrowserSession`. */
    browserSession?: { id: ObjectId; device: string };
  }
}

/** The raw token from `Authorization: Bearer <token>`, or a 401. */
export function bearerToken(req: Request): string {
  const header = req.get('authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(header);
  if (!match) throw HttpError.unauthorized();
  return match[1]!;
}

/** For Muvance Browser's own routes: a valid browser sign-in, loaded onto `req.user`. */
export const requireBrowserSession: RequestHandler = async (req, _res, next) => {
  try {
    const found = await sessionsService.resolveBrowser(bearerToken(req));
    if (!found) return next(HttpError.unauthorized('You were signed out. Please sign in again.'));
    req.user = found.user;
    req.browserSession = { id: found.sessionId, device: found.device };
    next();
  } catch (error) {
    next(error);
  }
};
