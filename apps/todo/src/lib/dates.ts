import type { TodoRepeat } from '@muvance/shared';

/** Times are the device's own (the team is in Dhaka). Friday is the weekend. */

const DAY = 24 * 60 * 60_000;

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime();
export const dayDiff = (a: Date, b: Date) =>
  Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY);

/** The next time a repeating task comes back, after now. */
export function nextOccurrence(from: Date, repeat: TodoRepeat, now = new Date()): Date {
  let d = new Date(from);
  const step = () => {
    switch (repeat) {
      case 'daily':
        d = addDays(d, 1);
        break;
      case 'weekdays':
        d = addDays(d, 1);
        while (d.getDay() === 5) d = addDays(d, 1);
        break;
      case 'weekly':
        d = addDays(d, 7);
        break;
      case 'monthly': {
        const day = from.getDate();
        const next = new Date(d.getFullYear(), d.getMonth() + 1, 1, d.getHours(), d.getMinutes());
        const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(day, last));
        d = next;
        break;
      }
      default:
        d = addDays(d, 1);
    }
  };
  step();
  for (let guard = 0; d <= now && guard < 1000; guard++) step();
  return d;
}

const timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const longFmt = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});

export const formatTime = (d: Date) => timeFmt.format(d).replace(':00', '');
export const formatLongDay = (d: Date) => longFmt.format(d);

/** "Today", "Tomorrow", "Yesterday", "Mon", "Dec 18". */
export function formatDay(d: Date, now = new Date()) {
  const diff = dayDiff(d, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return weekdayFmt.format(d);
  return dateFmt.format(d);
}

/** "Today 4 PM", "Tomorrow", "Mon 10:30 AM". */
export function formatDue(dueAt: string, allDay: boolean, now = new Date()) {
  const d = new Date(dueAt);
  const day = formatDay(d, now);
  return allDay ? day : `${day} ${formatTime(d)}`;
}

/** Past its time (timed tasks), or past its day (date-only tasks). */
export function isOverdue(dueAt: string | null, allDay: boolean, now = new Date()) {
  if (!dueAt) return false;
  const d = new Date(dueAt);
  return allDay ? dayDiff(d, now) < 0 : d.getTime() < now.getTime();
}

/** For <input type="date"> and <input type="time">. */
export const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toTimeInput = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export function fromInputs(date: string, time: string | null) {
  const [y, m, day] = date.split('-').map(Number);
  const [h, min] = (time ?? '00:00').split(':').map(Number);
  return new Date(y!, m! - 1, day!, h ?? 0, min ?? 0);
}

/** Handy times to pick from. */
export function quickTimes(now = new Date()) {
  const at = (d: Date, h: number, m = 0) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
  const inHour = new Date(now.getTime() + 60 * 60_000);
  inHour.setMinutes(Math.ceil(inHour.getMinutes() / 5) * 5, 0, 0);
  const options: { label: string; date: Date; allDay?: boolean }[] = [
    { label: 'In 1 hour', date: inHour },
  ];
  if (now.getHours() < 17) options.push({ label: 'This evening', date: at(now, 18) });
  else if (now.getHours() < 21) options.push({ label: 'Tonight', date: at(now, 21) });
  const tomorrow = addDays(now, 1);
  options.push({ label: 'Tomorrow morning', date: at(tomorrow, 10) });
  // The next Saturday: the start of the work week.
  let sat = addDays(now, 1);
  while (sat.getDay() !== 6) sat = addDays(sat, 1);
  options.push({ label: `${weekdayFmt.format(sat)} ${dateFmt.format(sat)}`, date: at(sat, 10) });
  return options;
}
