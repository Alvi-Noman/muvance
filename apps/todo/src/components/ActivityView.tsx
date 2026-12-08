import { useState } from 'react';
import {
  AlarmClock,
  ArrowRightLeft,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  PhoneCall,
  RefreshCw,
  Share2,
  StickyNote,
  UserRound,
} from 'lucide-react';
import type { TodoActivityDto, TodoActivityEntryDto, TodoActivityKind } from '@muvance/shared';
import {
  byDay,
  dayKey,
  downloadCsv,
  formatClock,
  formatDayTitle,
  formatPeriod,
  kindLabel,
  printReport,
  rangeOf,
  roleOf,
  share,
  shiftAnchor,
  statsLine,
  statsOf,
  useActivity,
  type Period,
  type ReportInput,
} from '@/lib/activity';
import { cn } from '@/lib/cn';
import { ALL, useStore, viewPerson } from '@/lib/store';
import { toast } from '@/lib/ui-state';
import { Avatar, Menu, MenuItem, Spinner } from '@/ui';

const kindIcons: Record<TodoActivityKind, typeof PhoneCall> = {
  task: CheckCircle2,
  call: PhoneCall,
  note: StickyNote,
  stage: ArrowRightLeft,
  meeting: CalendarCheck,
  follow_up: AlarmClock,
  lead: UserRound,
};

const kindTone: Record<TodoActivityKind, string> = {
  task: 'bg-emerald-50 text-emerald-600',
  call: 'bg-accent-soft text-accent',
  note: 'bg-amber-50 text-amber-600',
  stage: 'bg-violet-50 text-violet-600',
  meeting: 'bg-violet-50 text-violet-600',
  follow_up: 'bg-sky-50 text-sky-600',
  lead: 'bg-canvas text-muted',
};

const periods: { id: Period; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

/** What people did, day by day: ticked-off tasks and CRM calls, with exports. */
export function ActivityView() {
  const me = useStore((s) => s.me);
  const viewingId = useStore((s) => s.viewingId);
  const canSeeTeam = useStore((s) => s.canSeeTeam);
  const [period, setPeriod] = useState<Period>('day');
  const [anchor, setAnchor] = useState(() => dayKey(new Date()));
  const { from, to } = rangeOf(period, anchor);
  const userId = canSeeTeam && viewingId && viewingId !== me?.id ? viewingId : null;
  const { data, loading, error, reload } = useActivity(from, to, userId);
  const team = viewingId === ALL && canSeeTeam;
  const today = dayKey(new Date());
  const atLatest = to >= today;

  const report: ReportInput | null = data && me ? { data, period, by: me.name } : null;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-black/[0.04] p-1">
          {periods.map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={cn(
                'h-8 rounded-lg px-3 text-[13px] font-medium transition',
                period === p.id ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink',
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex items-center rounded-xl bg-white ring-1 ring-line">
          <button
            onClick={() => setAnchor(shiftAnchor(period, anchor, -1))}
            className="rounded-l-xl p-2 text-muted hover:text-ink"
            aria-label="Earlier"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-[150px] px-1 text-center text-[13px] font-medium">
            {formatPeriod(period, from, to)}
          </span>
          <button
            onClick={() => setAnchor(shiftAnchor(period, anchor, 1))}
            disabled={atLatest}
            className="rounded-r-xl p-2 text-muted hover:text-ink disabled:opacity-30"
            aria-label="Later"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        {!atLatest && (
          <button
            onClick={() => setAnchor(today)}
            className="h-9 rounded-xl px-3 text-[13px] font-medium text-accent hover:bg-accent-soft"
          >
            Today
          </button>
        )}
        <div className="flex-1" />
        {loading && <Spinner className="size-4 text-muted" />}
        <ExportMenu report={report} />
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-800">
          <span className="flex-1">{error}</span>
          <button onClick={reload} className="inline-flex items-center gap-1 font-medium">
            <RefreshCw className="size-3.5" /> Retry
          </button>
        </div>
      )}

      {!data ? (
        loading ? (
          <div className="flex justify-center py-16">
            <Spinner className="size-5 text-muted" />
          </div>
        ) : null
      ) : team ? (
        <TeamSummary data={data} />
      ) : (
        <PersonTimeline data={data} single={from === to} mine={!userId} />
      )}
    </div>
  );
}

function ExportMenu({ report }: { report: ReportInput | null }) {
  return (
    <Menu
      button={(_, toggle) => (
        <button
          onClick={toggle}
          disabled={!report}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-medium text-white hover:bg-black disabled:opacity-40"
        >
          <Download className="size-4" />
          Export
        </button>
      )}
    >
      {(close) =>
        report && (
          <>
            <MenuItem
              icon={<FileText />}
              onClick={() => {
                close();
                printReport(report);
              }}
            >
              <span>
                PDF report
                <span className="block text-[11px] text-muted">Choose “Save as PDF”</span>
              </span>
            </MenuItem>
            <MenuItem
              icon={<FileSpreadsheet />}
              onClick={() => {
                close();
                downloadCsv(report);
              }}
            >
              <span>
                Excel (CSV)
                <span className="block text-[11px] text-muted">Every entry, one per row</span>
              </span>
            </MenuItem>
            <MenuItem
              icon={<Share2 />}
              onClick={() => {
                close();
                void share(report)
                  .then((r) => r === 'copied' && toast('Summary copied: paste it anywhere'))
                  .catch(() => toast('Could not share'));
              }}
            >
              <span>
                Share
                <span className="block text-[11px] text-muted">WhatsApp, email, chat</span>
              </span>
            </MenuItem>
          </>
        )
      }
    </Menu>
  );
}

function StatTiles({ entries }: { entries: TodoActivityEntryDto[] }) {
  const s = statsOf(entries);
  const tiles = [
    { label: 'Tasks done', value: s.tasks },
    { label: 'Calls', value: s.calls },
    { label: 'Talked to', value: s.connected },
    { label: 'Notes & other', value: s.notes + s.other },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl bg-white px-4 py-3 ring-1 ring-line">
          <p className="text-[12px] text-muted">{t.label}</p>
          <p className="text-2xl font-semibold tracking-tight tabular-nums">{t.value}</p>
        </div>
      ))}
    </div>
  );
}

function PersonTimeline({
  data,
  single,
  mine,
}: {
  data: TodoActivityDto;
  single: boolean;
  mine: boolean;
}) {
  const person = data.people[0];
  const days = byDay(data.entries);
  return (
    <>
      {person && (
        <div className="flex items-center gap-3">
          <Avatar name={person.name} url={person.avatarUrl} className="size-10 text-xs" />
          <div className="min-w-0">
            <p className="text-[15px] font-semibold tracking-tight">
              {mine ? 'Your activity' : person.name}
            </p>
            <p className="text-[12.5px] text-muted">
              {roleOf(person) || 'Team member'} · {statsLine(statsOf(data.entries))}
            </p>
          </div>
        </div>
      )}
      <StatTiles entries={data.entries} />
      {days.length === 0 ? (
        <div className="rounded-2xl bg-white px-6 py-12 text-center ring-1 ring-line">
          <CheckCircle2 className="mx-auto size-7 text-stone-300" />
          <p className="mt-2 font-medium">Nothing recorded {single ? 'this day' : 'yet'}</p>
          <p className="mx-auto mt-1 max-w-sm text-[13px] text-muted">
            Ticking off a task adds it here automatically, and so do calls and notes logged on leads
            in the CRM.
          </p>
        </div>
      ) : (
        days.map(([day, entries]) => (
          <section key={day} className="overflow-hidden rounded-2xl bg-white ring-1 ring-line">
            <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line px-4 py-3">
              <h3 className="text-[14.5px] font-semibold tracking-tight">{formatDayTitle(day)}</h3>
              <span className="text-[12px] text-muted">{statsLine(statsOf(entries))}</span>
            </header>
            <ol className="divide-y divide-line/70">
              {entries.map((e) => (
                <Entry key={e.id} entry={e} adminUrl={data.adminUrl} />
              ))}
            </ol>
          </section>
        ))
      )}
    </>
  );
}

function Entry({ entry: e, adminUrl }: { entry: TodoActivityEntryDto; adminUrl: string }) {
  const Icon = kindIcons[e.kind];
  const body = (
    <>
      <span className="w-14 shrink-0 pt-1.5 text-[12px] text-muted tabular-nums">
        {formatClock(e.at)}
      </span>
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-lg',
          e.kind === 'call' && e.outcome === 'connected'
            ? 'bg-accent text-white'
            : kindTone[e.kind],
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] leading-snug">
          <span className="font-medium">{e.title}</span>
        </span>
        <span className="mt-0.5 block text-[12px] text-muted">
          {kindLabel(e)}
          {e.client && ` · ${e.client}`}
        </span>
        {e.detail && (
          <span className="mt-1.5 block rounded-lg bg-canvas px-2.5 py-1.5 text-[12.5px] whitespace-pre-wrap text-stone-700">
            {e.detail}
          </span>
        )}
      </span>
    </>
  );
  return (
    <li>
      {e.leadId ? (
        <a
          href={`${adminUrl}/leads/${e.leadId}`}
          target="_blank"
          rel="noreferrer"
          className="group flex gap-2.5 px-4 py-2.5 hover:bg-canvas/60"
        >
          {body}
          <ExternalLink className="mt-1.5 size-3.5 shrink-0 text-muted opacity-0 group-hover:opacity-100" />
        </a>
      ) : (
        <div className="flex gap-2.5 px-4 py-2.5">{body}</div>
      )}
    </li>
  );
}

/** Managers' "Everyone": a line per person; tap one to see their day. */
function TeamSummary({ data }: { data: TodoActivityDto }) {
  const rows = data.people
    .map((p) => {
      const mine = data.entries.filter((e) => e.personId === p.id);
      return { p, s: statsOf(mine), last: mine.at(-1) ?? null };
    })
    .sort((a, b) => b.s.total - a.s.total || a.p.name.localeCompare(b.p.name));
  return (
    <>
      <StatTiles entries={data.entries} />
      <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-line">
        <div className="hidden grid-cols-[1fr_repeat(4,80px)] gap-2 border-b border-line px-4 py-2.5 text-[11px] font-semibold tracking-wide text-muted uppercase sm:grid">
          <span>Person</span>
          <span className="text-right">Tasks</span>
          <span className="text-right">Calls</span>
          <span className="text-right">Talked</span>
          <span className="text-right">Other</span>
        </div>
        <ul className="divide-y divide-line/70">
          {rows.map(({ p, s, last }) => (
            <li key={p.id}>
              <button
                onClick={() => void viewPerson(p.id)}
                className="grid w-full grid-cols-1 items-center gap-2 px-4 py-3 text-left hover:bg-canvas/60 sm:grid-cols-[1fr_repeat(4,80px)]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={p.name} url={p.avatarUrl} className="size-8 text-[10px]" />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-medium">{p.name}</span>
                    <span className="block truncate text-[12px] text-muted">
                      {last
                        ? `Last: ${kindLabel(last).toLowerCase()} at ${formatClock(last.at)}`
                        : roleOf(p) || 'Team member'}
                    </span>
                    <span className="mt-0.5 block text-[12px] font-medium text-ink sm:hidden">
                      {s.total ? statsLine(s) : 'Nothing yet'}
                    </span>
                  </span>
                </span>
                {[s.tasks, s.calls, s.connected, s.notes + s.other].map((n, i) => (
                  <span
                    key={i}
                    className={cn(
                      'hidden text-right text-[14px] tabular-nums sm:block',
                      n ? 'font-semibold' : 'text-stone-300',
                    )}
                  >
                    {n}
                  </span>
                ))}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
