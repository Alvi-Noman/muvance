import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

/**
 * A date filter like Meta Ads Manager's: ready-made ranges plus a calendar for your own. Days are
 * in your own time zone. "Last N days" leaves out today, as Meta does; the button shows the dates.
 *
 * Kept in the URL as `range` (a preset id) or `from` and `to` (days, both included).
 */

const PRESETS = [
  { id: 'all', label: 'Maximum' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'today_yesterday', label: 'Today and yesterday' },
  { id: 'last_3d', label: 'Last 3 days' },
  { id: 'last_7d', label: 'Last 7 days' },
  { id: 'last_14d', label: 'Last 14 days' },
  { id: 'last_28d', label: 'Last 28 days' },
  { id: 'last_30d', label: 'Last 30 days' },
  { id: 'this_week', label: 'This week' },
  { id: 'last_week', label: 'Last week' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
] as const;
type PresetId = (typeof PRESETS)[number]['id'];

/** First and last day, both included. Null for "Maximum". */
type Days = { start: Date; end: Date } | null;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) => a.getTime() === startOfDay(b).getTime();
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function parseDay(key: string | null) {
  const m = key?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function presetDays(id: PresetId, now = new Date()): Days {
  const today = startOfDay(now);
  const last = (n: number) => ({ start: addDays(today, -n), end: addDays(today, -1) });
  // Weeks start on Sunday, like Meta's.
  const weekStart = addDays(today, -today.getDay());
  switch (id) {
    case 'all':
      return null;
    case 'today':
      return { start: today, end: today };
    case 'yesterday':
      return { start: addDays(today, -1), end: addDays(today, -1) };
    case 'today_yesterday':
      return { start: addDays(today, -1), end: today };
    case 'last_3d':
      return last(3);
    case 'last_7d':
      return last(7);
    case 'last_14d':
      return last(14);
    case 'last_28d':
      return last(28);
    case 'last_30d':
      return last(30);
    case 'this_week':
      return { start: weekStart, end: today };
    case 'last_week':
      return { start: addDays(weekStart, -7), end: addDays(weekStart, -1) };
    case 'this_month':
      return { start: new Date(today.getFullYear(), today.getMonth(), 1), end: today };
    case 'last_month':
      return {
        start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
        end: new Date(today.getFullYear(), today.getMonth(), 0),
      };
  }
}

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
function describeDays(days: Days) {
  if (!days) return '';
  const fmt = days.start.getFullYear() === new Date().getFullYear() ? shortDate : longDate;
  return sameDay(days.start, days.end)
    ? fmt.format(days.start)
    : `${fmt.format(days.start)} – ${fmt.format(days.end)}`;
}

export type DateRange = {
  /** The preset, or "custom". */
  range: PresetId | 'custom';
  /** Start of the first day, ISO. */
  from?: string;
  /** Start of the day after the last, ISO (not included). */
  to?: string;
  /** "Last 7 days", "1 Dec – 10 Dec". */
  label: string;
  /** The dates, for presets: "15 Dec – 21 Dec". */
  detail: string;
};

/** Reads the range from the URL. `fallback` is the preset used when none is set. */
export function readDateRange(params: URLSearchParams, fallback: PresetId = 'all'): DateRange {
  const customStart = parseDay(params.get('from'));
  const customEnd = parseDay(params.get('to')) ?? customStart;
  let range: DateRange['range'];
  let days: Days;
  if (customStart && customEnd) {
    range = 'custom';
    days =
      customStart <= customEnd
        ? { start: customStart, end: customEnd }
        : { start: customEnd, end: customStart };
  } else {
    range = PRESETS.find((p) => p.id === params.get('range'))?.id ?? fallback;
    days = presetDays(range);
  }
  const preset = PRESETS.find((p) => p.id === range);
  return {
    range,
    from: days?.start.toISOString(),
    to: days ? addDays(days.end, 1).toISOString() : undefined,
    label: preset?.label ?? describeDays(days),
    detail: preset && days ? describeDays(days) : '',
  };
}

/** The URL changes that select a range (pass them to your `update`). */
export type DateRangeChange = { range: string | null; from: string | null; to: string | null };

export function DateRangeFilter({
  value,
  onChange,
  className,
}: {
  value: DateRange;
  onChange: (change: DateRangeChange) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={box} className={cn('relative', className)}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-full items-center gap-2 rounded-xl border border-hud/20 bg-void/60 px-3.5 text-left text-sm text-neutral-950 transition hover:border-hud/40"
      >
        <CalendarDays className="size-4 shrink-0 text-neutral-500" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          {value.label}
          {value.detail && <span className="ml-1.5 text-neutral-500">{value.detail}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-neutral-400" aria-hidden />
      </button>
      {open && (
        <Picker
          value={value}
          onCancel={() => setOpen(false)}
          onApply={(change) => {
            onChange(change);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function Picker({
  value,
  onCancel,
  onApply,
}: {
  value: DateRange;
  onCancel: () => void;
  onApply: (change: DateRangeChange) => void;
}) {
  const current = (): Days =>
    value.from && value.to
      ? { start: new Date(value.from), end: addDays(new Date(value.to), -1) }
      : null;
  const [choice, setChoice] = useState<DateRange['range']>(value.range);
  const [days, setDays] = useState<Days>(current);
  /** The first day picked on the calendar, waiting for the second. */
  const [picking, setPicking] = useState<Date | null>(null);
  const today = startOfDay(new Date());
  const [month, setMonth] = useState(() => {
    const base = days?.end ?? today;
    return new Date(base.getFullYear(), base.getMonth() - 1, 1);
  });

  const choose = (id: PresetId) => {
    setChoice(id);
    setPicking(null);
    const next = presetDays(id);
    setDays(next);
    if (next) setMonth(new Date(next.end.getFullYear(), next.end.getMonth() - 1, 1));
  };

  const clickDay = (day: Date) => {
    setChoice('custom');
    if (!picking) {
      setPicking(day);
      setDays({ start: day, end: day });
    } else {
      setDays(day < picking ? { start: day, end: picking } : { start: picking, end: day });
      setPicking(null);
    }
  };

  const apply = () => {
    if (choice === 'custom' && days) {
      onApply({ range: null, from: dayKey(days.start), to: dayKey(days.end) });
    } else {
      onApply({ range: choice === 'all' ? null : choice, from: null, to: null });
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Pick dates"
      className="absolute top-full left-0 z-30 mt-2 flex w-[min(44rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-black/10 bg-white shadow-xl sm:flex-row"
    >
      <ul className="flex max-h-48 shrink-0 flex-col overflow-y-auto border-b border-black/[0.06] p-2 sm:max-h-none sm:w-48 sm:border-r sm:border-b-0">
        {PRESETS.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={choice === p.id}
              onClick={() => choose(p.id)}
              className={cn(
                'w-full rounded-lg px-3 py-1.5 text-left text-sm transition-colors',
                choice === p.id
                  ? 'bg-hud/15 font-medium text-hud'
                  : 'text-neutral-700 hover:bg-neutral-100',
              )}
            >
              {p.label}
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            aria-pressed={choice === 'custom'}
            onClick={() => {
              setChoice('custom');
              setPicking(null);
            }}
            className={cn(
              'w-full rounded-lg px-3 py-1.5 text-left text-sm transition-colors',
              choice === 'custom'
                ? 'bg-hud/15 font-medium text-hud'
                : 'text-neutral-700 hover:bg-neutral-100',
            )}
          >
            Custom
          </button>
        </li>
      </ul>
      <div className="min-w-0 flex-1 p-4">
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
            className="grid size-8 place-items-center rounded-lg hover:bg-neutral-100"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
            className="grid size-8 place-items-center rounded-lg hover:bg-neutral-100"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <Month month={month} days={days} today={today} onPick={clickDay} />
          <Month
            month={new Date(month.getFullYear(), month.getMonth() + 1, 1)}
            days={days}
            today={today}
            onPick={clickDay}
            className="hidden sm:block"
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-3">
          <p className="text-sm text-neutral-600">
            {days ? describeDays(days) : 'All time'}
            {picking && <span className="ml-2 text-neutral-400">Now pick the last day</span>}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button size="sm" disabled={choice === 'custom' && !days} onClick={apply}>
              Update
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

const monthTitle = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function Month({
  month,
  days,
  today,
  onPick,
  className,
}: {
  month: Date;
  days: Days;
  today: Date;
  onPick: (day: Date) => void;
  className?: string;
}) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [
    ...Array.from({ length: first.getDay() }, () => null),
    ...Array.from(
      { length: count },
      (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
    ),
  ];
  return (
    <div className={className}>
      <p className="mb-2 text-center text-sm font-medium text-neutral-900">
        {monthTitle.format(month)}
      </p>
      <div className="grid grid-cols-7 text-center text-xs text-neutral-400">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((day, i) => {
          if (!day) return <span key={`blank-${i}`} />;
          const inRange = !!days && day >= days.start && day <= days.end;
          const edge = !!days && (sameDay(days.start, day) || sameDay(days.end, day));
          const future = day > today;
          return (
            <button
              key={day.getTime()}
              type="button"
              disabled={future}
              onClick={() => onPick(day)}
              aria-pressed={inRange}
              aria-label={longDate.format(day)}
              className={cn(
                'h-8 text-sm tabular-nums transition-colors disabled:text-neutral-300',
                edge
                  ? 'rounded-lg bg-neutral-950 font-medium text-white'
                  : inRange
                    ? 'bg-hud/15 text-neutral-900'
                    : 'rounded-lg text-neutral-700 hover:bg-neutral-100',
                sameDay(today, day) && !edge && 'font-semibold text-hud',
              )}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
