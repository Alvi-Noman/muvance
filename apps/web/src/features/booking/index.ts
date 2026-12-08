// Public API of the feature: import from '@/features/booking', not from its internals.
export { BookingThankYou } from './components/BookingThankYou';
export { BookingWidget } from './components/BookingWidget';
export { getAvailability } from './api/booking-api';
export { detectedTimeZone, formatSlotTime, groupSlotsByDay, dayKeyToDate } from './lib/time';
export { isThankYouState, THANK_YOU_PATH, type ThankYouState } from './lib/thank-you';
