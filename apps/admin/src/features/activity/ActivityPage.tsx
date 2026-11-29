import { Activity, BellRing, ChevronLeft, ChevronRight, Settings2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { workStateLabels, type PersonDayDto } from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Avatar, EmptyState, PageHeader, PageLoader } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { AlertsList } from './AlertsList';
import { MonitoringSettingsForm } from './MonitoringSettingsForm';
import {
  STATE_COLORS,
  clock,
  dayLabel,
  hm,
  shiftDay,
  todayInDhaka,
  useActivityAlerts,
  useActivityOverview,
} from './activity-api';

const TABS = [
  { value: 'team', label: 'Team', icon: Activity },
  { value: 'alerts', label: 'Alerts', icon: BellRing },
  { value: 'settings', label: 'Settings', icon: Settings2 },
] as const;
type Tab = (typeof TABS)[number]['value'];

export function StatusDot({ state }: { state: PersonDayDto['now'] }) {
  if (!state) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
      <span
        className={cn('size-2 rounded-full', state === 'active' && 'animate-pulse')}
        style={{ background: STATE_COLORS[state], boxShadow: `0 0 8px ${STATE_COLORS[state]}` }}
      />
      {workStateLabels[state]}
    </span>
  );
}

export function WorkingBar({ percent }: { percent: number }) {
  const color = percent >= 75 ? '#3fe3a6' : percent >= 60 ? '#ffb547' : '#ff5f7a';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-black/10">
        <div className="h-full rounded-full" style={{ width: `${percent}%`, background: color }} />
      </div>
      <span className="w-9 text-right text-sm font-semibold tabular-nums" style={{ color }}>
        {percent}%
      </span>
    </div>
  );
}

function DayPicker({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  const today = todayInDhaka();
  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Previous day"
        onClick={() => onChange(shiftDay(day, -1))}
      >
        <ChevronLeft className="size-4" />
      </Button>
      <input
        type="date"
        value={day}
        max={today}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="h-9 rounded-lg border border-black/10 bg-transparent px-2 text-sm"
        aria-label="Day"
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label="Next day"
        disabled={day >= today}
        onClick={() => onChange(shiftDay(day, 1))}
      >
        <ChevronRight className="size-4" />
      </Button>
      {day !== today && (
        <Button variant="secondary" size="sm" onClick={() => onChange(today)}>
          Today
        </Button>
      )}
    </div>
  );
}

function TeamOverview({ day, setDay }: { day: string; setDay: (d: string) => void }) {
  const { data, isPending } = useActivityOverview(day);
  const isToday = day === todayInDhaka();
  const people = [...(data ?? [])].sort((a, b) => a.workingPercent - b.workingPercent);
  const count = (pred: (p: PersonDayDto) => boolean) => people.filter(pred).length;

  const stats = isToday
    ? [
        {
          label: 'Working now',
          value: count((p) => p.now === 'active' || p.now === 'other-app'),
          color: STATE_COLORS.active,
        },
        {
          label: 'Idle or PC locked',
          value: count((p) => p.now === 'idle' || p.now === 'away'),
          color: STATE_COLORS.idle,
        },
        { label: 'On break', value: count((p) => p.now === 'break'), color: STATE_COLORS.break },
        { label: 'Offline', value: count((p) => p.now === 'offline'), color: STATE_COLORS.offline },
      ]
    : [
        { label: 'People', value: people.length, color: STATE_COLORS['other-app'] },
        {
          label: 'Under 60% working',
          value: count((p) => p.workingPercent < 60),
          color: STATE_COLORS.offline,
        },
        { label: 'Never started', value: count((p) => !p.firstActivity), color: STATE_COLORS.idle },
        {
          label: 'Alerts',
          value: people.reduce((n, p) => n + p.alerts, 0),
          color: STATE_COLORS.break,
        },
      ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutral-500">
          {dayLabel(day)} {isToday && '· updates every minute'}
        </p>
        <DayPicker day={day} onChange={setDay} />
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="px-5 py-4">
            <p className="hud-label text-[10px] text-neutral-500">{s.label}</p>
            <p className="mt-1 font-serif text-3xl tabular-nums" style={{ color: s.color }}>
              {s.value}
            </p>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title="Who is doing what"
          description="Working = time in Muvance Browser or other apps, as a share of the work day so far (allowed breaks not counted). Lowest first."
        />
        {isPending ? (
          <PageLoader />
        ) : !people.length ? (
          <EmptyState
            icon={<Activity className="size-5" />}
            title="No one to show yet"
            description="People appear here once they use Muvance Browser. The owner is not monitored."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="hud-label border-b border-black/[0.06] text-left text-[10px] text-neutral-500">
                  {[
                    'Person',
                    'Working',
                    'Started',
                    'Last active',
                    'Browser',
                    'Other apps',
                    'Idle',
                    'Breaks',
                    'Offline',
                    'Top sites',
                    'Alerts',
                  ].map((h) => (
                    <th key={h} className="px-4 py-3 font-medium whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {people.map((p) => (
                  <tr key={p.userId} className="transition-colors hover:bg-hud/[0.04]">
                    <td className="px-4 py-3">
                      <Link
                        to={`/activity/${p.userId}?day=${day}`}
                        className="flex min-w-[210px] items-center gap-3 whitespace-nowrap"
                      >
                        <Avatar name={p.name} />
                        <span className="min-w-0">
                          <span className="block font-medium text-neutral-950 hover:text-hud">
                            {p.name}
                          </span>
                          <StatusDot state={p.now} />
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {p.scheduledSeconds ? <WorkingBar percent={p.workingPercent} /> : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {p.firstActivity ? (
                        clock(p.firstActivity)
                      ) : (
                        <span className="text-red-500">Not yet</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {p.lastActivity ? clock(p.lastActivity) : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{hm(p.seconds.active)}</td>
                    <td className="px-4 py-3 tabular-nums">{hm(p.seconds['other-app'])}</td>
                    <td
                      className={cn(
                        'px-4 py-3 tabular-nums',
                        p.seconds.idle + p.seconds.away > 1800 && 'font-semibold text-amber-500',
                      )}
                    >
                      {hm(p.seconds.idle + p.seconds.away)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{hm(p.seconds.break)}</td>
                    <td
                      className={cn(
                        'px-4 py-3 tabular-nums',
                        p.seconds.offline > 1800 && 'font-semibold text-red-500',
                      )}
                    >
                      {hm(p.seconds.offline)}
                    </td>
                    <td className="max-w-[260px] px-4 py-3">
                      <span className="block truncate text-neutral-600">
                        {p.topSites.map((s) => `${s.domain} ${hm(s.seconds)}`).join(' · ') || '—'}
                      </span>
                      {p.notWorkSeconds > 0 && (
                        <span className="text-xs text-red-500">
                          Non-work sites {hm(p.notWorkSeconds)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {p.alerts ? (
                        <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-500">
                          {p.alerts}
                        </span>
                      ) : (
                        <span className="text-neutral-400">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.value === params.get('tab'))?.value ?? 'team') as Tab;
  const day = params.get('day') ?? todayInDhaka();
  const { data: alerts } = useActivityAlerts();
  const unseen = alerts?.filter((a) => !a.seen).length ?? 0;

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next);
  };

  return (
    <>
      <PageHeader
        title="Activity"
        description="What your team does during work hours in Muvance Browser: time working, idle, on breaks and offline, and the sites they use."
      />

      <div className="mb-5 flex flex-wrap gap-1.5" role="tablist" aria-label="Activity">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => set({ tab: t.value === 'team' ? null : t.value })}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors',
              tab === t.value
                ? 'bg-hud text-void'
                : 'border border-black/10 text-neutral-600 hover:border-black/30',
            )}
          >
            <t.icon className="size-4" />
            {t.label}
            {t.value === 'alerts' && unseen > 0 && (
              <span className="rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white">
                {unseen}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'team' && (
        <TeamOverview day={day} setDay={(d) => set({ day: d === todayInDhaka() ? null : d })} />
      )}
      {tab === 'alerts' && <AlertsList alerts={alerts} />}
      {tab === 'settings' && <MonitoringSettingsForm />}
    </>
  );
}
