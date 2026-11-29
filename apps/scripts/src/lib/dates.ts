// Dates are handled as calendar days in Bangladesh time (UTC+6, no DST).
const OFFSET_MS = 6 * 60 * 60 * 1000;
export const WEEK_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

/** Today in Dhaka as YYYY-MM-DD. */
export function todayDhaka(now = new Date()): string {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayOfWeek(day: string): WeekDay {
  return WEEK_DAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]!;
}

/** The first day of the week containing `day`. */
export function weekStartOf(day: string, start: WeekDay = 'SAT'): string {
  const idx = new Date(`${day}T00:00:00Z`).getUTCDay();
  const startIdx = WEEK_DAYS.indexOf(start);
  return addDays(day, -((idx - startIdx + 7) % 7));
}

/** DDMM for ad names. */
export function ddmm(day: string): string {
  return `${day.slice(8, 10)}${day.slice(5, 7)}`;
}

export function prettyDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Days since the start of the week (0 = first day). Thursday = 5 when weeks start on Saturday. */
export function dayIndexInWeek(day: string, start: WeekDay = 'SAT'): number {
  const idx = new Date(`${day}T00:00:00Z`).getUTCDay();
  return (idx - WEEK_DAYS.indexOf(start) + 7) % 7;
}
