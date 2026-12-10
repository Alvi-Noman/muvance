import type { WorkSegmentInput, WorkState } from '@muvance/shared';

/** What the person is doing at one moment. */
export interface Seen {
  state: WorkState;
  url: string | null;
  title: string | null;
}

/** The stretch still going on. */
export interface Current extends Seen {
  id: string;
  start: number;
  end: number;
}

/** Checks run every 30 seconds; a longer silence means the PC was asleep. */
export const MAX_GAP_MS = 95_000;
/** The server keeps at most 30 minutes per stretch, so longer ones are split. */
export const MAX_STRETCH_MS = 25 * 60_000;
/** Shorter moments (switching through tabs) are folded into what follows. */
export const MIN_STRETCH_MS = 3000;
const MAX_SLEEP_MS = 12 * 60 * 60_000;

const newId = () => crypto.randomUUID();

export const toInput = (c: Current): WorkSegmentInput => ({
  id: c.id,
  start: new Date(c.start).toISOString(),
  end: new Date(c.end).toISOString(),
  state: c.state,
  url: c.url ? c.url.slice(0, 2000) : null,
  title: c.title ? c.title.slice(0, 300) : null,
});

/** The time a PC slept, as "away" stretches. */
function asleep(from: number, to: number): Current[] {
  const out: Current[] = [];
  for (let start = Math.max(from, to - MAX_SLEEP_MS); start < to; start += MAX_STRETCH_MS) {
    const end = Math.min(start + MAX_STRETCH_MS, to);
    out.push({ id: newId(), start, end, state: 'away', url: null, title: null });
  }
  return out;
}

/**
 * Moves the record to `now`. `seen` is null when nothing should be recorded any more (signed out,
 * after work). Every change of tab or window is reported as it happens, so until this moment the
 * person was still doing what `current` says.
 */
export function advance(
  current: Current | null,
  seen: Seen | null,
  now: number,
): { closed: Current[]; current: Current | null } {
  const next = (): Current | null => seen && { id: newId(), start: now, end: now, ...seen };
  // (A clock moved backwards also starts over.)
  if (!current || now < current.end) return { closed: [], current: next() };

  if (now - current.end > MAX_GAP_MS) {
    const kept = current.end > current.start ? [current] : [];
    return { closed: [...kept, ...asleep(current.end, now)], current: next() };
  }

  const extended = { ...current, end: now };
  const same = seen && seen.state === current.state && seen.url === current.url;
  if (same && now - current.start < MAX_STRETCH_MS) {
    return { closed: [], current: { ...extended, title: seen.title || current.title } };
  }
  if (seen && !same && now - current.start < MIN_STRETCH_MS) {
    return { closed: [], current: { ...extended, ...seen } };
  }
  return { closed: now > current.start ? [extended] : [], current: next() };
}
