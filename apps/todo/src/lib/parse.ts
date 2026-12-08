import type { TodoPriority, TodoRepeat } from '@muvance/shared';
import { addDays } from './dates';

/**
 * Reads a time out of a quick-add line, like most to-do apps:
 *   "Send report tomorrow 4pm"  "Call Rafi in 30 min"  "Invoice every month 10am !"
 * What it understood is taken out of the title.
 */
export interface Parsed {
  title: string;
  dueAt: Date | null;
  allDay: boolean;
  priority: TodoPriority;
  repeat: TodoRepeat;
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dayIndex = (word: string) => DAYS.indexOf(word.slice(0, 3).toLowerCase());
const DAY_WORD =
  '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)';

export function parseQuickAdd(input: string, now = new Date()): Parsed {
  let text = ` ${input} `;
  let priority: TodoPriority = 0;
  let repeat: TodoRepeat = 'none';
  let day: Date | null = null;
  let time: { h: number; m: number } | null = null;
  let exact: Date | null = null;

  // The last match wins: times come at the end ("Launch Friday combo sat" is due Saturday).
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const all = [...text.matchAll(new RegExp(re.source, `${re.flags.replace('g', '')}g`))];
    const m = all.at(-1);
    if (!m || m.index === undefined) return false;
    fn(m);
    text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`;
    return true;
  };

  take(/\s(!!|!urgent|#urgent)(?=\s)/i, () => (priority = 2));
  if (!priority) take(/\s(!|!high|#high)(?=\s)/i, () => (priority = 1));

  // Repeats ("every …" only: "weekly report" is a title).
  take(/\severy\s?day(?=\s)/i, () => (repeat = 'daily'));
  take(/\severy\s?weekday(?=\s)/i, () => (repeat = 'weekdays'));
  take(/\severy\s?month(?=\s)/i, () => (repeat = 'monthly'));
  take(/\severy\s?week(?=\s)/i, () => (repeat = 'weekly'));
  take(new RegExp(`\\severy\\s${DAY_WORD}(?=\\s)`, 'i'), (m) => {
    repeat = 'weekly';
    day = nextWeekday(now, dayIndex(m[1]!), true);
  });

  // "in 30 min", "in 2 hours", "in 3 days".
  take(/\sin\s(\d{1,3})\s?(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)(?=\s)/i, (m) => {
    const n = Number(m[1]);
    const unit = m[2]!.toLowerCase()[0];
    if (unit === 'd') day = addDays(now, n);
    else exact = new Date(now.getTime() + n * (unit === 'h' ? 60 : 1) * 60_000);
  });

  // Days.
  take(/\s(today|tonight)(?=\s)/i, (m) => {
    day = now;
    if (m[1]!.toLowerCase() === 'tonight') time = { h: 21, m: 0 };
  });
  take(/\s(tomorrow|tmrw?|tmr)(?=\s)/i, () => (day = addDays(now, 1)));
  if (!day) {
    take(new RegExp(`\\s(?:on\\s|next\\s)?${DAY_WORD}(?=\\s)`, 'i'), (m) => {
      day = nextWeekday(now, dayIndex(m[1]!), false);
    });
  }

  // Times: "at 5", "5pm", "5:30 pm", "17:00", "noon".
  take(/\s(?:at\s)?(noon)(?=\s)/i, () => (time = { h: 12, m: 0 }));
  if (!time) {
    take(/\s(?:at\s)?(\d{1,2})(?::(\d{2}))?\s?(am|pm)(?=\s)/i, (m) => {
      let h = Number(m[1]) % 12;
      if (m[3]!.toLowerCase() === 'pm') h += 12;
      time = { h, m: Number(m[2] ?? 0) };
    });
  }
  if (!time) {
    take(/\s(?:at\s)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i, (m) => {
      time = { h: Number(m[1]), m: Number(m[2]) };
    });
  }
  if (!time) {
    take(/\sat\s(\d{1,2})(?=\s)/i, (m) => {
      let h = Number(m[1]);
      // Work hours run 9 AM to 11 PM: "at 5" means 5 PM.
      if (h >= 1 && h <= 8) h += 12;
      if (h <= 23) time = { h, m: 0 };
    });
  }

  let dueAt: Date | null = exact;
  let allDay = false;
  const t = time as { h: number; m: number } | null;
  const d = day as Date | null;
  if (!dueAt && (d || t)) {
    const base = d ?? now;
    dueAt = new Date(base.getFullYear(), base.getMonth(), base.getDate(), t?.h ?? 0, t?.m ?? 0);
    if (!t) allDay = true;
    // A time that has passed today means tomorrow.
    else if (!d && dueAt <= now) dueAt = addDays(dueAt, 1);
  }

  const title = text.replace(/\s+/g, ' ').trim();
  // Nothing left but a date: keep what was typed.
  if (!title)
    return { title: input.trim(), dueAt: null, allDay: false, priority: 0, repeat: 'none' };
  return { title, dueAt, allDay, priority, repeat };
}

function nextWeekday(now: Date, index: number, includeToday: boolean) {
  let d = includeToday ? now : addDays(now, 1);
  while (d.getDay() !== index) d = addDays(d, 1);
  return d;
}
