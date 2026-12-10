import { rateLimit } from 'express-rate-limit';
import { isTest } from '@/config/env';

const message = {
  error: { message: 'Too many attempts. Please wait a few minutes and try again.' },
};

/** Slows down password guessing: 10 failed sign-ins per 15 minutes per IP. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message,
  skip: () => isTest,
});

/** Stops spam bookings from the public website: 10 per hour per IP. */
export const bookingLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message,
  skip: () => isTest,
});

/** A general ceiling for the whole API. */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message,
  skip: () => isTest,
});

/** Academy: playing a video asks for many pieces, and a whole office may share one address. */
export const academyLimiter = rateLimit({
  windowMs: 60_000,
  limit: 3000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message,
  skip: () => isTest,
});

/** Stops spam on the website's invest and training forms: 10 per hour per IP. */
export const applicationLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message,
  skip: () => isTest,
});

/** The guideline checkout's three steps (details, payment, meeting time): 30 per hour per IP. */
export const checkoutLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message,
  skip: () => isTest,
});
