import type { MeetingCalendar } from '@muvance/shared';
import { useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatDayHeading, formatTime } from '@/lib/format';
import { useMeetings } from './leads-api';

/** The team picks times from 9 AM to 11 PM, later than the website's booking hours. */
const FIRST_MINUTE = 9 * 60;
const LAST_MINUTE = 23 * 60;
const STEP_MINUTES = 30;
const DAYS_AHEAD = 90;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const keyToDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const monthName = (year: number, month: number) =>
  new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(year, month, 1));

/** Every slot start on a day, your time, that hasn't passed yet. */
function slotsOn(key: string, now: number) {
  const day = keyToDate(key);
  const slots: string[] = [];
  for (let m = FIRST_MINUTE; m <= LAST_MINUTE; m += STEP_MINUTES) {
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, m);
    if (at.getTime() > now) slots.push(at.toISOString());
  }
  return slots;
}

/**
 * A month calendar and that day's times, like the booking page on muvance.com, from 9 AM to
 * 11 PM. With blockBooked, times that clash with a scheduled meeting are crossed out.
 */
export function SlotPicker({
  value,
  onChange,
  durationMinutes = 30,
  blockBooked = true,
  calendar = 'main',
}: {
  value: string | null;
  onChange: (iso: string) => void;
  durationMinutes?: number;
  blockBooked?: boolean;
  /** Whose booked times to grey out: website calls (main), Growth Starter or 10k Website. */
  calendar?: MeetingCalendar;
}) {
  // Read the clock once, when the picker opens.
  const [now] = useState(() => Date.now());
  const todayKey = dayKey(new Date(now));
  const { data: meetings } = useMeetings('upcoming', calendar);
  const busy = useMemo(
    () =>
      blockBooked
        ? (meetings ?? [])
            .filter((m) => m.status === 'scheduled')
            .map((m) => [Date.parse(m.startsAt), Date.parse(m.endsAt)] as const)
        : [],
    [meetings, blockBooked],
  );
  const isBooked = (slot: string) => {
    const start = Date.parse(slot);
    const end = start + durationMinutes * 60_000;
    return busy.some(([s, e]) => s < end && e > start);
  };

  const firstDay = slotsOn(todayKey, now).length
    ? todayKey
    : dayKey(new Date(new Date(now).setDate(new Date(now).getDate() + 1)));
  const lastDate = new Date(now);
  lastDate.setDate(lastDate.getDate() + DAYS_AHEAD);
  const lastDay = dayKey(lastDate);

  const [selectedDay, setSelectedDay] = useState(() =>
    value ? dayKey(new Date(value)) : firstDay,
  );
  const [view, setView] = useState(() => {
    const d = keyToDate(selectedDay);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const first = keyToDate(firstDay);
  const canBack = view.year > first.getFullYear() || view.month > first.getMonth();
  const canForward =
    view.year < lastDate.getFullYear() ||
    (view.year === lastDate.getFullYear() && view.month < lastDate.getMonth());
  const shift = (delta: number) => {
    const d = new Date(view.year, view.month + delta, 1);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };

  const leadingBlanks = new Date(view.year, view.month, 1).getDay();
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const slots = slotsOn(selectedDay, now);

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9.5rem]">
      <div>
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold" aria-live="polite">
            {monthName(view.year, view.month)}{' '}
            <span className="font-normal text-neutral-500">{view.year}</span>
          </p>
          <div className="flex gap-1">
            <NavButton label="Previous month" disabled={!canBack} onClick={() => shift(-1)}>
              <ChevronLeft className="size-4" />
            </NavButton>
            <NavButton label="Next month" disabled={!canForward} onClick={() => shift(1)}>
              <ChevronRight className="size-4" />
            </NavButton>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold tracking-[0.12em] text-neutral-400 uppercase">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-7 gap-1">
          {Array.from({ length: leadingBlanks }, (_, i) => (
            <span key={`blank-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const key = dayKey(new Date(view.year, view.month, i + 1));
            const open = key >= firstDay && key <= lastDay;
            const selected = key === selectedDay;
            return (
              <button
                key={key}
                type="button"
                disabled={!open}
                aria-pressed={selected}
                onClick={() => setSelectedDay(key)}
                className={cn(
                  'relative grid h-9 place-items-center rounded-lg text-sm font-medium transition-colors',
                  selected
                    ? 'bg-neutral-950 text-white'
                    : open
                      ? 'bg-neutral-100 text-neutral-900 hover:bg-neutral-200'
                      : 'cursor-default text-neutral-300',
                )}
              >
                {i + 1}
                {key === todayKey && (
                  <span className="absolute bottom-1 size-1 rounded-full bg-current" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-sm font-semibold">
          {formatDayHeading(keyToDate(selectedDay).toISOString())}
        </p>
        <ul className="mt-3 grid max-h-[17rem] grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-1">
          {slots.map((slot) => {
            const booked = isBooked(slot);
            const chosen = slot === value;
            return (
              <li key={slot}>
                <button
                  type="button"
                  disabled={booked}
                  aria-pressed={chosen}
                  onClick={() => onChange(slot)}
                  aria-label={booked ? `${formatTime(slot)}, booked` : undefined}
                  className={cn(
                    'w-full rounded-lg border py-2 text-sm font-medium tabular-nums transition-colors',
                    chosen
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : booked
                        ? 'cursor-not-allowed border-black/5 bg-neutral-50 text-neutral-300 line-through'
                        : 'border-black/10 hover:border-neutral-950',
                  )}
                >
                  {formatTime(slot)}
                </button>
              </li>
            );
          })}
          {!slots.length && <li className="text-sm text-neutral-500">No times left today.</li>}
        </ul>
      </div>
    </div>
  );
}

function NavButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-full text-neutral-500 transition hover:bg-black/5 hover:text-neutral-950 disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}
