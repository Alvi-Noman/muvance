import { useState } from 'react';
import { AlarmClock, CalendarClock, MessageCircle, Phone, PhoneCall } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { followUpChannelLabels, meetingTypeLabels, type FollowUpDto } from '@muvance/shared';
import { Button, buttonStyles } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, PageHeader, PageLoader } from '@/components/ui/misc';
import { useCan, useMe } from '@/features/auth/auth';
import { useFromHere } from '@/features/leads/back-link';
import { DueLabel, FollowUpModal, LogCallModal } from '@/features/leads/FollowUpTools';
import { useFollowUps, useMeetings, useUpdateFollowUp } from '@/features/leads/leads-api';
import { StageBadge, TrackBadge } from '@/features/leads/stage-badges';
import { cn } from '@/lib/cn';
import { formatDayHeading, formatRelative, formatTime } from '@/lib/format';

/** WhatsApp wants the number with country code; Bangladeshi numbers often come without it. */
function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, '');
  const full = /^01\d{9}$/.test(digits) ? `88${digits}` : digits;
  return `https://wa.me/${full}`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Splits open follow-ups into overdue, today and later (by your own clock). */
function groupOpen(items: FollowUpDto[]) {
  const now = Date.now();
  const tomorrow = startOfDay(new Date()) + 86_400_000;
  const overdue: FollowUpDto[] = [];
  const today: FollowUpDto[] = [];
  const later: FollowUpDto[] = [];
  for (const f of items) {
    const t = new Date(f.dueAt).getTime();
    if (t <= now) overdue.push(f);
    else if (t < tomorrow) today.push(f);
    else later.push(f);
  }
  return { overdue, today, later };
}

type View = 'open' | 'done';

/**
 * Everything to follow up on, oldest due first: the calls to make today and the ones that slipped.
 * Log a call straight from here; it finishes the follow-up and sets the next.
 */
export function FollowUpsPage() {
  const [view, setView] = useState<View>('open');
  const [mine, setMine] = useState(false);
  const { data, isPending } = useFollowUps(view, mine);
  const [calling, setCalling] = useState<FollowUpDto | null>(null);
  const [moving, setMoving] = useState<FollowUpDto | null>(null);
  const items = data ?? [];
  const groups = view === 'open' ? groupOpen(items) : null;

  return (
    <>
      <PageHeader
        title="Follow-ups"
        description="Calls and messages you planned. Every open lead should have one, or a meeting."
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="Which follow-ups"
          className="inline-flex gap-1 rounded-xl border border-hud/20 bg-void/60 p-1"
        >
          {(
            [
              ['open', 'To do'],
              ['done', 'Done'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={cn(
                'rounded-lg px-4 py-1.5 text-sm font-medium transition-colors',
                view === id ? 'bg-hud/15 text-hud' : 'text-neutral-500 hover:text-neutral-950',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-neutral-600">
          <input
            type="checkbox"
            className="size-4 accent-neutral-950"
            checked={mine}
            onChange={(e) => setMine(e.target.checked)}
          />
          Only mine
        </label>
      </div>

      {isPending ? (
        <PageLoader />
      ) : !items.length ? (
        <EmptyState
          title={view === 'open' ? 'Nothing to follow up' : 'Nothing done in the last 2 weeks'}
          description={
            view === 'open'
              ? 'Set a follow-up when you log a call, or from a lead’s page. Leads with no next step are under Leads → No next step.'
              : 'Follow-ups you finish show up here.'
          }
        />
      ) : groups ? (
        <div className="space-y-6">
          <BookedToday />
          <Section
            title="Overdue"
            tone="red"
            items={groups.overdue}
            {...{ setCalling, setMoving }}
          />
          <Section title="Today" items={groups.today} {...{ setCalling, setMoving }} />
          <Section title="Later" items={groups.later} showDay {...{ setCalling, setMoving }} />
        </div>
      ) : (
        <Section title="Done" items={items} showDay {...{ setCalling, setMoving }} />
      )}

      <LogCallModal
        lead={
          calling?.lead
            ? {
                id: calling.leadId,
                name: calling.lead.name,
                callAttempts: calling.lead.callAttempts,
              }
            : null
        }
        followUpId={calling?.id}
        open={!!calling}
        onClose={() => setCalling(null)}
      />
      <FollowUpModal
        leadId={moving?.leadId ?? ''}
        leadName={moving?.lead?.name ?? ''}
        followUp={moving}
        open={!!moving}
        onClose={() => setMoving(null)}
      />
    </>
  );
}

function Section({
  title,
  tone,
  items,
  showDay,
  setCalling,
  setMoving,
}: {
  title: string;
  tone?: 'red';
  items: FollowUpDto[];
  showDay?: boolean;
  setCalling: (f: FollowUpDto) => void;
  setMoving: (f: FollowUpDto) => void;
}) {
  if (!items.length) return null;
  return (
    <section>
      <h2
        className={cn(
          'mb-2 text-xs font-semibold tracking-widest uppercase',
          tone === 'red' ? 'text-red-600' : 'text-neutral-500',
        )}
      >
        {title} · {items.length}
      </h2>
      <Card>
        <ul className="divide-y divide-black/[0.05]">
          {items.map((f) => (
            <Row key={f.id} f={f} showDay={showDay} onCall={setCalling} onMove={setMoving} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

function Row({
  f,
  showDay,
  onCall,
  onMove,
}: {
  f: FollowUpDto;
  showDay?: boolean;
  onCall: (f: FollowUpDto) => void;
  onMove: (f: FollowUpDto) => void;
}) {
  const canWrite = useCan('leads:write');
  const update = useUpdateFollowUp();
  const from = useFromHere('Follow-ups');
  const lead = f.lead;
  const open = f.status === 'open';

  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/leads/${f.leadId}`}
            state={from}
            className="font-medium text-neutral-900 hover:underline"
          >
            {lead?.name ?? 'Deleted lead'}
          </Link>
          {lead && <StageBadge stage={lead.stage} />}
          {lead?.track && <TrackBadge track={lead.track} />}
        </div>
        <p className="mt-0.5 text-sm text-neutral-500">
          {lead?.businessName ? `${lead.businessName} · ` : ''}
          {lead?.phone}
          {lead && lead.callAttempts > 0 && (
            <span className="text-amber-700">
              {' '}
              · {lead.callAttempts} unanswered call{lead.callAttempts > 1 ? 's' : ''}
            </span>
          )}
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {open ? (
            <DueLabel dueAt={f.dueAt} />
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
              <AlarmClock className="size-3.5" aria-hidden />
              Done {f.doneAt ? formatRelative(f.doneAt) : ''}
            </span>
          )}
          <span className="text-xs text-neutral-500">
            {followUpChannelLabels[f.channel]}
            {showDay ? ` · ${formatDayHeading(f.dueAt)}` : ''}, {formatTime(f.dueAt)}
            {f.assignee ? ` · ${f.assignee.name}` : ''}
            {f.createdBy && f.assignee && f.createdBy.id !== f.assignee.id
              ? ` (from ${f.createdBy.name})`
              : ''}
          </span>
        </p>
        {f.note && <p className="mt-1 text-sm text-neutral-700">{f.note}</p>}
      </div>

      {open && lead && (
        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
            className={buttonStyles({ variant: 'secondary', size: 'sm' })}
          >
            <Phone className="size-3.5" aria-hidden />
            Call
          </a>
          <a
            href={whatsappLink(lead.phone)}
            target="_blank"
            rel="noreferrer"
            className={buttonStyles({ variant: 'secondary', size: 'sm' })}
          >
            <MessageCircle className="size-3.5" aria-hidden />
            WhatsApp
          </a>
          {canWrite && (
            <>
              {f.channel === 'call' ? (
                <Button size="sm" onClick={() => onCall(f)}>
                  <PhoneCall className="size-3.5" aria-hidden />
                  Log call
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() =>
                    update.mutate(
                      { id: f.id, status: 'done' },
                      { onSuccess: () => toast.success('Done') },
                    )
                  }
                >
                  Done
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => onMove(f)}>
                Move
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** Booked meetings still to come today: the priority calls, next to the follow-ups. */
function BookedToday() {
  const from = useFromHere('Follow-ups');
  const me = useMe().data;
  const { data } = useMeetings('upcoming');
  const tomorrow = startOfDay(new Date()) + 86_400_000;
  const today = (data ?? []).filter(
    (m) =>
      m.status === 'scheduled' &&
      new Date(m.startsAt).getTime() < tomorrow &&
      // Growth Starter meetings show only to the teammate handling them.
      (m.calendar !== 'growth' || m.host?.id === me?.id),
  );
  if (!today.length) return null;
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-neutral-800">
        <CalendarClock className="size-4" aria-hidden />
        Booked calls today
        <span className="font-normal text-neutral-500">{today.length}</span>
      </h2>
      <Card className="divide-y divide-black/5">
        {today.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <Link to={`/leads/${m.leadId}`} state={from} className="font-medium hover:underline">
                {m.lead?.name ?? 'Deleted lead'}
              </Link>
              <p className="text-sm text-neutral-500">
                {meetingTypeLabels[m.type]} · {formatTime(m.startsAt)}
                {m.lead?.businessName ? ` · ${m.lead.businessName}` : ''}
              </p>
            </div>
            {m.lead && (
              <a
                href={`tel:${m.lead.phone.replace(/[^d+]/g, '')}`}
                className={buttonStyles({ size: 'sm', variant: 'secondary' })}
              >
                <Phone className="size-3.5" aria-hidden />
                Call
              </a>
            )}
          </div>
        ))}
      </Card>
    </section>
  );
}
