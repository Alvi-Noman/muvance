import { ArrowLeft, ChevronDown, Globe } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  workStateLabels,
  workStates,
  type PersonDayDetailDto,
  type WorkSegmentDto,
  type WorkState,
} from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Avatar, EmptyState, PageLoader } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { StatusDot, WorkingBar } from './ActivityPage';
import { AlertBadge } from './AlertsList';
import {
  STATE_COLORS,
  clock,
  dayLabel,
  hm,
  shiftDay,
  todayInDhaka,
  usePersonActivity,
} from './activity-api';

/** The work day as one bar: each stretch coloured by what they were doing; gaps are offline. */
function Timeline({ data, clockNow }: { data: PersonDayDetailDto; clockNow: number }) {
  const start = Date.parse(data.workStart);
  const end = Date.parse(data.workEnd);
  const span = end - start;
  const pct = (t: number) => `${((Math.min(Math.max(t, start), end) - start) / span) * 100}%`;
  const width = (a: number, b: number) =>
    `${((Math.min(b, end) - Math.max(a, start)) / span) * 100}%`;
  const now = data.day === todayInDhaka() ? Math.min(clockNow, end) : end;
  const hours: number[] = [];
  for (let t = start; t <= end; t += 3_600_000) hours.push(t);

  return (
    <div className="px-5 py-5">
      <div className="relative h-10 overflow-hidden rounded-lg bg-black/[0.04]">
        {/* Offline is the background up to now. */}
        <div
          className="absolute inset-y-0 left-0"
          style={{ width: pct(now), background: `${STATE_COLORS.offline}33` }}
        />
        {data.segments.map((s, i) => {
          const a = Date.parse(s.start);
          const b = Date.parse(s.end);
          return (
            <div
              key={i}
              className="absolute inset-y-0"
              style={{ left: pct(a), width: width(a, b), background: STATE_COLORS[s.state] }}
              title={`${clock(a)}–${clock(b)} · ${workStateLabels[s.state]}${s.domain ? ` · ${s.domain}` : ''}${s.title ? ` · ${s.title}` : ''}`}
            />
          );
        })}
        {data.day === todayInDhaka() && clockNow < end && (
          <div
            className="absolute inset-y-0 w-0.5 bg-neutral-950"
            style={{ left: pct(clockNow) }}
            title="Now"
          />
        )}
      </div>
      <div className="relative mt-1.5 h-4 text-[10px] text-neutral-500">
        {hours.map((t) => (
          <span key={t} className="absolute -translate-x-1/2 tabular-nums" style={{ left: pct(t) }}>
            {clock(t).replace(':00', '')}
          </span>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
        {[...workStates, 'offline' as const].map((state) => (
          <span key={state} className="inline-flex items-center gap-1.5 text-xs text-neutral-600">
            <span className="size-2.5 rounded-sm" style={{ background: STATE_COLORS[state] }} />
            {workStateLabels[state]}
            <span className="font-semibold tabular-nums">{hm(data.seconds[state])}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Sites({ data }: { data: PersonDayDetailDto }) {
  const [open, setOpen] = useState<string | null>(null);
  const total = data.sites.reduce((n, s) => n + s.seconds, 0) || 1;
  if (!data.sites.length) {
    return (
      <EmptyState
        icon={<Globe className="size-5" />}
        title="No browsing yet"
        description="Sites appear here as they use the browser."
      />
    );
  }
  return (
    <ul className="divide-y divide-black/[0.05]">
      {data.sites.map((s) => (
        <li key={s.domain}>
          <button
            type="button"
            className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-hud/[0.04]"
            onClick={() => setOpen(open === s.domain ? null : s.domain)}
            aria-expanded={open === s.domain}
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-medium text-neutral-900">
                  {s.domain === 'muvance-browser' ? 'Browser pages (new tab, settings…)' : s.domain}
                </span>
                {s.category && (
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                      s.category === 'work'
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-red-500/15 text-red-500',
                    )}
                  >
                    {s.category === 'work' ? 'Work' : 'Not work'}
                  </span>
                )}
              </span>
              <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-black/[0.06]">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${(s.seconds / total) * 100}%`,
                    background:
                      s.category === 'not-work' ? STATE_COLORS.offline : STATE_COLORS.active,
                  }}
                />
              </span>
            </span>
            <span className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">
              {hm(s.seconds)}
            </span>
            <ChevronDown
              className={cn(
                'size-4 shrink-0 text-neutral-400 transition-transform',
                open === s.domain && 'rotate-180',
              )}
            />
          </button>
          {open === s.domain && (
            <ul className="bg-black/[0.02] px-5 pb-3">
              {s.titles.map((t) => (
                <li key={t.title} className="flex gap-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate text-neutral-700">{t.title}</span>
                  <span className="shrink-0 text-neutral-500 tabular-nums">{hm(t.seconds)}</span>
                </li>
              ))}
              {!s.titles.length && (
                <li className="py-1.5 text-sm text-neutral-500">No page titles.</li>
              )}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

const FILTERS = [
  { value: 'all', label: 'Everything' },
  { value: 'problems', label: 'Idle, locked & offline' },
  { value: 'browser', label: 'Browsing' },
] as const;

/** Rows for the log, with offline gaps added between stretches. */
function logRows(
  data: PersonDayDetailDto,
  clockNow: number,
): (WorkSegmentDto | { start: string; end: string; state: 'offline' })[] {
  const rows: (WorkSegmentDto | { start: string; end: string; state: 'offline' })[] = [];
  let cursor = Date.parse(data.workStart);
  const until =
    data.day === todayInDhaka()
      ? Math.min(clockNow, Date.parse(data.workEnd))
      : Date.parse(data.workEnd);
  for (const s of data.segments) {
    const a = Date.parse(s.start);
    if (a - cursor >= 60_000)
      rows.push({ start: new Date(cursor).toISOString(), end: s.start, state: 'offline' });
    rows.push(s);
    cursor = Math.max(cursor, Date.parse(s.end));
  }
  if (until - cursor >= 60_000 && data.segments.length) {
    rows.push({
      start: new Date(cursor).toISOString(),
      end: new Date(until).toISOString(),
      state: 'offline',
    });
  }
  return rows;
}

function Log({ data, clockNow }: { data: PersonDayDetailDto; clockNow: number }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all');
  const rows = useMemo(() => logRows(data, clockNow), [data, clockNow]);
  const shown = rows.filter((r) => {
    if (filter === 'problems')
      return r.state === 'idle' || r.state === 'away' || r.state === 'offline';
    if (filter === 'browser') return r.state === 'active';
    return true;
  });
  return (
    <>
      <div className="flex flex-wrap gap-1.5 border-b border-black/[0.06] px-5 py-3">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            className={cn(
              'h-8 rounded-full px-3 text-xs font-medium',
              filter === f.value
                ? 'bg-hud text-void'
                : 'border border-black/10 text-neutral-600 hover:border-black/30',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <ul className="max-h-[560px] divide-y divide-black/[0.05] overflow-y-auto">
        {[...shown].reverse().map((r, i) => {
          const a = Date.parse(r.start);
          const b = Date.parse(r.end);
          const state = r.state as WorkState | 'offline';
          const seg = 'domain' in r ? r : null;
          return (
            <li key={i} className="flex items-start gap-3 px-5 py-2.5 text-sm">
              <span className="w-32 shrink-0 text-xs text-neutral-500 tabular-nums">
                {clock(a)} – {clock(b)}
              </span>
              <span
                className="mt-1.5 size-2 shrink-0 rounded-full"
                style={{ background: STATE_COLORS[state] }}
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-neutral-900">
                  {seg?.domain && state === 'active'
                    ? seg.domain === 'muvance-browser'
                      ? 'Browser page'
                      : seg.domain
                    : workStateLabels[state]}
                </span>
                {seg?.title && (
                  <span className="block truncate text-xs text-neutral-500">{seg.title}</span>
                )}
              </span>
              <span className="shrink-0 text-xs font-semibold text-neutral-600 tabular-nums">
                {hm((b - a) / 1000)}
              </span>
            </li>
          );
        })}
        {!shown.length && (
          <li className="px-5 py-8 text-center text-sm text-neutral-500">Nothing here.</li>
        )}
      </ul>
    </>
  );
}

/** The current time, refreshed every 30 seconds (for the live parts of today's view). */
function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function PersonActivityPage() {
  const clockNow = useClock();
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const day = params.get('day') ?? todayInDhaka();
  const today = todayInDhaka();
  const { data, isPending } = usePersonActivity(id, day);
  const setDay = (d: string) => setParams(d === today ? {} : { day: d });

  if (isPending || !data) return <PageLoader />;

  const stats = [
    { label: 'Working', node: <WorkingBar percent={data.workingPercent} /> },
    {
      label: 'Started',
      node: data.firstActivity ? (
        clock(data.firstActivity)
      ) : (
        <span className="text-red-500">Not yet</span>
      ),
    },
    { label: 'Last active', node: data.lastActivity ? clock(data.lastActivity) : '—' },
    { label: 'Idle + locked', node: hm(data.seconds.idle + data.seconds.away) },
    { label: 'Breaks', node: hm(data.seconds.break) },
    { label: 'Offline', node: hm(data.seconds.offline) },
    { label: 'Non-work sites', node: hm(data.notWorkSeconds) },
  ];

  return (
    <>
      <Link
        to={`/activity${day !== today ? `?day=${day}` : ''}`}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-hud"
      >
        <ArrowLeft className="size-4" /> Activity
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={data.name} className="size-12 text-sm" />
          <div>
            <h1 className="font-serif text-3xl leading-none tracking-wider">{data.name}</h1>
            <div className="mt-2 flex items-center gap-3 text-sm text-neutral-500">
              {dayLabel(day)}
              <StatusDot state={data.now} />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setDay(shiftDay(day, -1))}>
            Previous day
          </Button>
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className="h-8 rounded-lg border border-black/10 bg-transparent px-2 text-sm"
            aria-label="Day"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={day >= today}
            onClick={() => setDay(shiftDay(day, 1))}
          >
            Next day
          </Button>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {stats.map((s) => (
          <Card key={s.label} className="px-4 py-3">
            <p className="hud-label text-[10px] text-neutral-500">{s.label}</p>
            <div className="mt-1 text-lg font-semibold tabular-nums text-neutral-950">{s.node}</div>
          </Card>
        ))}
      </div>

      <Card className="mb-5">
        <CardHeader
          title="Day timeline"
          description={`Work hours ${clock(data.workStart)} – ${clock(data.workEnd)}. Hover a stretch for details.`}
        />
        <Timeline data={data} clockNow={clockNow} />
      </Card>

      {data.alertList.length > 0 && (
        <Card className="mb-5">
          <CardHeader title="Alerts" />
          <ul className="divide-y divide-black/[0.05]">
            {data.alertList.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                <span className="w-16 shrink-0 pt-0.5 text-xs text-neutral-500 tabular-nums">
                  {clock(a.at)}
                </span>
                <AlertBadge type={a.type} />
                <p className="text-sm text-neutral-800">{a.message}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Sites"
            description="Time with each site in front, during work hours. Click for page titles."
          />
          <Sites data={data} />
        </Card>
        <Card>
          <CardHeader title="Activity log" description="Everything they did, newest first." />
          <Log data={data} clockNow={clockNow} />
        </Card>
      </div>
    </>
  );
}
