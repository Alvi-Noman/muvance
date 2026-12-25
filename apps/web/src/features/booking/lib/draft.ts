import {
  salesVerdict,
  UNFINISHED_FIELDS,
  type OfferChoice,
  type TypedEntry,
} from '@muvance/shared';

/** Where they are with the Growth Starter offer, shown instead of booking when sales are low. */
export type OfferState = 'shown' | OfferChoice;

/**
 * What this visitor has typed into the booking form, including answers they later changed.
 * Kept for the tab, so changing the time or reloading carries on with the same entry.
 */
type Draft = {
  id: string | null;
  values: Record<string, string>;
  history: TypedEntry[];
  attempted: boolean;
  /** They raised a low sales answer and were turned away. */
  rejected: boolean;
  /** Missing on drafts saved before the offer existed. */
  offer?: OfferState | null;
};

const KEY = 'mv-booking-draft';
const MAX_ENTRIES = 60;
let draft: Draft | null = null;

export function getDraft(): Draft {
  if (draft) return draft;
  try {
    draft = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Draft | null;
  } catch {
    // Storage blocked: the draft still works until the page closes.
  }
  draft ??= {
    id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : null,
    values: {},
    history: [],
    attempted: false,
    rejected: false,
    offer: null,
  };
  return draft;
}

function store() {
  try {
    if (draft) sessionStorage.setItem(KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(KEY);
  } catch {
    // As above.
  }
}

/**
 * Notes the form's current values. `done` says which field they've finished with (or all, when
 * pressing Book); other changes are noted as pauses in typing. Returns the newly finished ones.
 */
export function noteTyped(values: Record<string, string>, done?: string): TypedEntry[] {
  const current = getDraft();
  current.values = values;
  const finished: TypedEntry[] = [];
  for (const field of UNFINISHED_FIELDS) {
    const value = (values[field] ?? '').trim().slice(0, 500);
    const isDone = done === 'all' || done === field;
    let last = current.history.filter((h) => h.field === field).at(-1);
    if (!last && !value) continue;
    if (!last || last.value !== value) {
      const at = new Date().toISOString();
      if (last && !last.done && value.startsWith(last.value)) {
        // Still typing the same answer.
        Object.assign(last, { value, at });
      } else {
        last = { field, value, at, done: false };
        current.history.push(last);
      }
    }
    if (isDone && !last.done) {
      last.done = true;
      finished.push(last);
    }
    if (done === 'all') last.pressed = true;
  }
  while (current.history.length > MAX_ENTRIES) {
    // Sales answers matter most: drop the oldest of anything else first.
    const oldest = current.history.findIndex((h) => h.field !== 'monthlySales');
    current.history.splice(oldest === -1 ? 1 : oldest, 1);
  }
  store();
  return finished;
}

/** They've pressed Book with monthly sales under the minimum, so they've seen the error for it. */
export const gaveLowSales = () =>
  getDraft().history.some(
    (h) => h.field === 'monthlySales' && h.pressed && salesVerdict(h.value) === 'low',
  );

export function markAttempted() {
  getDraft().attempted = true;
  store();
}

/** The form showed them the Growth Starter offer, or they pressed one of its buttons. */
export function markOffer(state: OfferState) {
  getDraft().offer = state;
  store();
}

export function markRejected() {
  getDraft().rejected = true;
  store();
}

/** Booked: the next booking starts fresh. */
export function clearDraft() {
  draft = null;
  store();
}
