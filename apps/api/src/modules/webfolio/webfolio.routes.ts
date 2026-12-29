import { Router } from 'express';
import { createWebfolioBookingSchema } from '@muvance/shared';
import { bookingLimiter } from '@/middlewares/rate-limit';
import { validateBody } from '@/middlewares/validate';
import { bookingsService } from '@/modules/bookings/bookings.service';
import { webfolioService } from './webfolio.service';

/** Public: booking a call about a website, on webfolio.muvance.com. */
export const webfolioRouter = Router();

webfolioRouter.get('/availability', async (_req, res) => {
  res.set('Cache-Control', 'no-store').json(await bookingsService.getAvailability('webfolio'));
});

webfolioRouter.post(
  '/bookings',
  bookingLimiter,
  validateBody(createWebfolioBookingSchema),
  async (req, res) => {
    res.status(201).json(await webfolioService.book(req.body));
  },
);
