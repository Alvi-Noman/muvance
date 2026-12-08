import { useLocation } from 'react-router';

/** Router state a page passes when it opens a lead, so the lead's back link returns there. */
export type FromState = { from?: { path: string; label: string } };

/** State for a link to a lead: "back to <label>" returns to this page, filters and tab included. */
export function useFromHere(label: string): FromState {
  const { pathname, search } = useLocation();
  return { from: { path: pathname + search, label } };
}

/** Where the lead page's back link goes: the page that opened it, or All leads. */
export function useBackTo() {
  const state = useLocation().state as FromState | null;
  return state?.from ?? { path: '/leads', label: 'All leads' };
}
