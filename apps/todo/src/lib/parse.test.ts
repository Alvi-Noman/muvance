import { describe, expect, it } from 'vitest';
import { nextOccurrence } from './dates';
import { parseQuickAdd } from './parse';

// Tuesday, Dec 8 2026, 2:00 PM.
const now = new Date(2026, 11, 8, 14, 0);

describe('quick add', () => {
  it('reads days, times and repeats out of the title', () => {
    const a = parseQuickAdd('Send weekly report tomorrow 4pm', now);
    expect(a.title).toBe('Send weekly report');
    expect(a.dueAt).toEqual(new Date(2026, 11, 9, 16, 0));
    expect(a.allDay).toBe(false);

    const b = parseQuickAdd('Call Rafi in 30 min !', now);
    expect(b.title).toBe('Call Rafi');
    expect(b.dueAt).toEqual(new Date(2026, 11, 8, 14, 30));
    expect(b.priority).toBe(1);

    const c = parseQuickAdd('Invoice every month 10:30', now);
    expect(c).toMatchObject({ title: 'Invoice', repeat: 'monthly' });
    expect(c.dueAt).toEqual(new Date(2026, 11, 9, 10, 30));

    const d = parseQuickAdd('Creative review sat', now);
    expect(d).toMatchObject({ title: 'Creative review', allDay: true });
    expect(d.dueAt).toEqual(new Date(2026, 11, 12));

    expect(parseQuickAdd('Check ads at 5', now).dueAt).toEqual(new Date(2026, 11, 8, 17, 0));
    expect(parseQuickAdd('Plan the month', now)).toMatchObject({
      title: 'Plan the month',
      dueAt: null,
    });
    expect(parseQuickAdd('Setup monday campaigns', now).title).toBe('Setup campaigns');
    const e = parseQuickAdd('Launch Friday combo campaign sat', now);
    expect(e.title).toBe('Launch Friday combo campaign');
    expect(e.dueAt).toEqual(new Date(2026, 11, 12));
  });

  it('moves repeating tasks past now, skipping Fridays for weekdays', () => {
    expect(
      nextOccurrence(new Date(2026, 11, 10, 10), 'weekdays', new Date(2026, 11, 10, 11)),
    ).toEqual(new Date(2026, 11, 12, 10));
    expect(nextOccurrence(new Date(2026, 0, 31, 9), 'monthly', new Date(2026, 0, 31, 10))).toEqual(
      new Date(2026, 1, 28, 9),
    );
    expect(nextOccurrence(new Date(2026, 11, 1, 9), 'daily', now)).toEqual(
      new Date(2026, 11, 9, 9),
    );
  });
});
