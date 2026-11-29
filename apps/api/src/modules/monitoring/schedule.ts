import type { MonitoringSettings } from '@muvance/shared';
import { hostTimeZone } from '@/config/booking';

/** Work-time helpers in Bangladesh time (UTC+6, no daylight saving). */

const MINUTE = 60_000;
export const UTC_OFFSET_MINUTES = hostTimeZone.utcOffsetMinutes;
const offset = UTC_OFFSET_MINUTES * MINUTE;

/** The Bangladesh date of an instant, "YYYY-MM-DD". */
export const dayOf = (at: Date | number) =>
  new Date((typeof at === 'number' ? at : at.getTime()) + offset).toISOString().slice(0, 10);

/** 0 = Sunday … 6 = Saturday. */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

/** The work window of a day, as UTC milliseconds. */
export function workWindow(day: string, settings: Pick<MonitoringSettings, 'start' | 'end'>) {
  const midnight = Date.parse(`${day}T00:00:00Z`) - offset;
  return {
    start: midnight + minutesOf(settings.start) * MINUTE,
    end: midnight + minutesOf(settings.end) * MINUTE,
  };
}

export const isWorkDay = (day: string, settings: Pick<MonitoringSettings, 'days'>) =>
  settings.days.includes(weekdayOf(day));

/** "2:05 PM" in Bangladesh time. */
export const clock = (at: Date | number) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: hostTimeZone.name,
    hour: 'numeric',
    minute: '2-digit',
  }).format(typeof at === 'number' ? new Date(at) : at);

/** 4200 -> "1h 10m", 300 -> "5m". */
export function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** "youtube.com" for "https://www.youtube.com/watch?v=…"; null for non-web addresses. */
export function domainOf(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol === 'muvance:') return 'muvance-browser';
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.hostname.replace(/^www\./, '').toLowerCase() || null;
  } catch {
    return null;
  }
}

/** The address without its query string or #fragment (those can hold private data). */
export function cleanUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`.slice(0, 1000);
  } catch {
    return null;
  }
}
