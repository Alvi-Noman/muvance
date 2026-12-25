import { useEffect, useRef } from 'react';
import type { OfferChoice } from '@muvance/shared';
import { env } from '@/config/env';
import { newEventId, trackEvent, trackGrowthLead } from '@/lib/meta-pixel';
import { currentRecordingIds, markRecording } from '@/lib/session-recorder';
import { clearDraft, getDraft, noteTyped } from '../lib/draft';

const SAVE_AFTER_MS = 1200;

/**
 * Saves what someone types into the booking form as they go, including answers they change, so
 * the team can follow up if they never press Book. Booking takes them off the list.
 */
export function useUnfinishedBooking(slot: string | undefined, timeZone: string) {
  /** Values typed but not saved yet. */
  const pending = useRef<Record<string, string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Meta's InitiateCheckout goes once, when they first type into the form. */
  const started = useRef(false);
  const context = useRef({ slot, timeZone });
  useEffect(() => {
    context.current = { slot, timeZone };
  });

  /** Everything typed so far, as the API takes it. */
  const payload = () => {
    const { id, values, history, attempted, offer } = getDraft();
    if (!id || !history.length) return null;
    return {
      ...values,
      id,
      history,
      attempted,
      offerShown: !!offer,
      startsAt: context.current.slot,
      timeZone: context.current.timeZone,
      ...currentRecordingIds(),
    };
  };

  const send = (leaving = false) => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    noteTyped(pending.current);
    pending.current = null;
    const draft = payload();
    if (!draft) return;
    void fetch(`${env.API_URL}/booking-drafts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
      keepalive: leaving,
    }).catch(() => {});
  };

  // Leaving the page, switching apps or closing the form: save straight away.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') send(true);
    };
    const onLeave = () => send(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
      send(true);
    };
  }, []);

  return {
    onChange(values: Record<string, string>) {
      if (!started.current) {
        started.current = true;
        trackEvent('InitiateCheckout');
      }
      pending.current = values;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => send(), SAVE_AFTER_MS);
    },
    /** They left a field, or pressed Book ("all"). */
    onFieldDone(values: Record<string, string>, field: string) {
      const finished = noteTyped(values, field);
      for (const { field: name, value } of finished) markRecording('typed', { field: name, value });
      if (finished.length || field === 'all') pending.current = values;
      // Pressing Book saves only if the booking doesn't go through (see `save`).
      if (field !== 'all') send();
    },
    /**
     * They pressed a button on the Growth Starter offer. "Interested" is a Lead for Meta, sent
     * by the Pixel here and by the API with the same id.
     */
    chooseOffer(choice: OfferChoice) {
      markRecording('offer', { choice });
      const draft = payload();
      if (!draft) return;
      const eventId = newEventId();
      if (choice === 'interested') trackGrowthLead(eventId);
      void fetch(`${env.API_URL}/booking-drafts/offer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft, choice, eventId }),
        // They may close the page straight after pressing.
        keepalive: true,
      }).catch(() => {});
    },
    /** Save now: they pressed Book but it didn't go through. */
    save: () => send(),
    /** A booking is being made: hold the timed save. */
    hold: () => clearTimeout(timer.current),
    /** Booked: nothing left to save. */
    finish() {
      clearTimeout(timer.current);
      pending.current = null;
      clearDraft();
    },
  };
}
