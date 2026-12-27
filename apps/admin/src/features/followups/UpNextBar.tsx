import { useEffect, useState } from 'react';
import { AlarmClock, CalendarClock, ChevronDown, Phone } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { meetingTypeLabels } from '@muvance/shared';
import { useCan, useMe } from '@/features/auth/auth';
import { useFromHere, type FromState } from '@/features/leads/back-link';
import { useFollowUps, useMeetings } from '@/features/leads/leads-api';
import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/format';

/** Show a call this many minutes before it's due. */
const SOON_MINUTES = 15;
/** A follow-up stays "now" for this long after it's due; after that it's just overdue. */
const NOW_FOR_MINUTES = 60;
const MINUTE = 60_000;

type Item = {
  key: string;
  at: number;
  /** A booked meeting (its end), or a follow-up. */
  endsAt: number | null;
  title: string;
  leadId: string;
  phone: string | null;
};

/**
 * Across the top of every page: the call to make right now or in the next 15 minutes, booked
 * meetings and follow-ups both, with a countdown, a call button and the lead. Also how many
 * follow-ups are overdue. Shows nothing when there's nothing coming up.
 */
export function UpNextBar({ section }: { section: string }) {
  const canRead = useCan('leads:read');
  return canRead ? <UpNext section={section} /> : null;
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function countdown(item: Item, now: number) {
  const minutes = Math.round((item.at - now) / MINUTE);
  if (minutes > 0) return `in ${minutes} min`;
  if (item.endsAt && item.endsAt > now) return 'now';
  if (minutes === 0) return 'now';
  return `${-minutes} min late`;
}

function UpNext({ section }: { section: string }) {
  const now = useNow();
  const location = useLocation();
  const here = useFromHere(section);
  // On a lead's page, keep that page's own back link rather than pointing back at it.
  const from = /^\/leads\/[^/]+$/.test(location.pathname)
    ? ((location.state as FromState | null) ?? undefined)
    : here;
  const [open, setOpen] = useState(false);
  const me = useMe().data;
  const { data: meetings } = useMeetings('upcoming');
  const { data: followUps } = useFollowUps('open');

  const soon = now + SOON_MINUTES * MINUTE;
  const items: Item[] = [
    ...(meetings ?? [])
      .filter(
        (m) =>
          m.status === 'scheduled' &&
          Date.parse(m.startsAt) <= soon &&
          Date.parse(m.endsAt) > now &&
          // Growth Starter meetings show only to the teammate handling them.
          (m.calendar !== 'growth' || m.host?.id === me?.id),
      )
      .map((m) => ({
        key: `m-${m.id}`,
        at: Date.parse(m.startsAt),
        endsAt: Date.parse(m.endsAt),
        title: `${meetingTypeLabels[m.type]} with ${m.lead?.name ?? 'a lead'}`,
        leadId: m.leadId,
        phone: m.lead?.phone ?? null,
      })),
    ...(followUps ?? [])
      .filter((f) => {
        const at = Date.parse(f.dueAt);
        return at <= soon && at > now - NOW_FOR_MINUTES * MINUTE;
      })
      .map((f) => ({
        key: `f-${f.id}`,
        at: Date.parse(f.dueAt),
        endsAt: null,
        title: `Follow up with ${f.lead?.name ?? 'a lead'}`,
        leadId: f.leadId,
        phone: f.lead?.phone ?? null,
      })),
  ].sort((a, b) => a.at - b.at);
  const overdue = (followUps ?? []).filter(
    (f) => Date.parse(f.dueAt) <= now - NOW_FOR_MINUTES * MINUTE,
  ).length;

  if (!items.length && !overdue) return null;
  const [first, ...rest] = items;
  const urgent = !!first && first.at <= now + 5 * MINUTE;

  return (
    <div className="sticky top-16 z-20 mb-4 lg:top-4">
      <div
        role="status"
        className={cn(
          'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-2.5 text-sm shadow-sm backdrop-blur-md',
          first
            ? urgent
              ? 'border-red-200 bg-red-50/95 text-red-900'
              : 'border-amber-200 bg-amber-50/95 text-amber-900'
            : 'border-black/10 bg-white/90 text-neutral-700',
        )}
      >
        {first && (
          <>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              {first.endsAt ? (
                <CalendarClock className="size-4 shrink-0" aria-hidden />
              ) : (
                <AlarmClock className="size-4 shrink-0" aria-hidden />
              )}
              <span className="truncate">
                <strong className="font-semibold">{first.title}</strong>{' '}
                <span className="tabular-nums">
                  {countdown(first, now)} · {formatTime(new Date(first.at).toISOString())}
                </span>
              </span>
            </span>
            <span className="flex items-center gap-2">
              {first.phone && (
                <a
                  href={`tel:${first.phone.replace(/[^\d+]/g, '')}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                >
                  <Phone className="size-3.5" aria-hidden />
                  Call
                </a>
              )}
              <Link
                to={`/leads/${first.leadId}`}
                state={from}
                className="rounded-lg px-2 py-1.5 text-xs font-medium underline-offset-4 hover:underline"
              >
                Open lead
              </Link>
              {rest.length > 0 && (
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpen((o) => !o)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium hover:bg-black/5"
                >
                  +{rest.length} more
                  <ChevronDown
                    className={cn('size-3.5 transition-transform', open && 'rotate-180')}
                    aria-hidden
                  />
                </button>
              )}
            </span>
          </>
        )}
        {overdue > 0 && (
          <Link
            to="/follow-ups"
            className={cn(
              'text-xs font-medium text-red-700 underline-offset-4 hover:underline',
              !first && 'flex-1',
            )}
          >
            {overdue} follow-up{overdue === 1 ? '' : 's'} overdue →
          </Link>
        )}
        {open && rest.length > 0 && (
          <ul className="w-full space-y-1 border-t border-black/10 pt-2">
            {rest.map((item) => (
              <li key={item.key} className="flex items-center justify-between gap-3">
                <Link
                  to={`/leads/${item.leadId}`}
                  state={from}
                  className="truncate hover:underline"
                >
                  {item.title}
                </Link>
                <span className="shrink-0 text-xs tabular-nums">
                  {countdown(item, now)} · {formatTime(new Date(item.at).toISOString())}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
