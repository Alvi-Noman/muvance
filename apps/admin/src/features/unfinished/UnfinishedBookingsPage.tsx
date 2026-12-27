import { useEffect, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Hourglass,
  MessageCircle,
  Phone,
  PhoneCall,
  PlayCircle,
  Search,
  Banknote,
  CalendarPlus,
  Trash2,
  UserPlus,
  UserRound,
  XCircle,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  callOutcomeLabels,
  callOutcomes,
  GROWTH_STARTER_PRICE,
  isPhone,
  isWebsite,
  UNFINISHED_FIELDS,
  type CallOutcome,
  type GrowthProgressDto,
  type GrowthStage,
  type UnfinishedBookingDto,
  type UnfinishedListQuery,
} from '@muvance/shared';
import { Button, buttonStyles } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DateRangeFilter, readDateRange } from '@/components/ui/DateRangeFilter';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Badge, EmptyState, PageHeader, PageLoader } from '@/components/ui/misc';
import { Modal } from '@/components/ui/Modal';
import { NewLinkModal } from '@/features/accounts/PaymentModals';
import { useCan } from '@/features/auth/auth';
import { Can } from '@/features/auth/RequireAuth';
import { SlotPicker } from '@/features/leads/SlotPicker';
import { api, errorMessage, toQuery } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDateTime, formatRelative, websiteUrl } from '@/lib/format';
import { FIELD_LABELS } from './field-labels';

const queryKey = ['unfinished-bookings'] as const;

type Tab = { id: string; label: string; test: (item: UnfinishedBookingDto) => boolean };

/**
 * Someone with no website and low sales is in both of those lists. Others are in neither.
 * People who saw the Growth Starter offer are on the Under 4 lac page instead.
 */
const UNFINISHED_TABS: Tab[] = (
  [
    { id: 'all', label: 'All', test: () => true },
    { id: 'no-website', label: 'No website', test: (i) => i.noWebsite },
    { id: 'low-revenue', label: 'Disqualified for revenue', test: (i) => i.lowSales },
    { id: 'others', label: 'Others', test: (i) => !i.noWebsite && !i.lowSales },
  ] satisfies Tab[]
).map((t) => ({ ...t, test: (i: UnfinishedBookingDto) => !i.offer && t.test(i) }));

/**
 * Under 4 lac. To call first, by what they pressed on the Growth Starter offer (Interested
 * first); then where the team got with them: a meeting, the payment to receive, paid, or not.
 */
const toCall = (i: UnfinishedBookingDto) => !!i.offer && !i.growth;
const OFFER_TABS: Tab[] = [
  {
    id: 'interested',
    label: 'Interested',
    test: (i) => toCall(i) && i.offer?.choice === 'interested',
  },
  {
    id: 'budget-low',
    label: 'Budget low',
    test: (i) => toCall(i) && i.offer?.choice === 'budget_low',
  },
  { id: 'no-click', label: 'Saw offer, no click', test: (i) => toCall(i) && !i.offer?.choice },
  { id: 'meeting', label: 'Meeting scheduled', test: (i) => i.growth?.stage === 'meeting' },
  { id: 'payment', label: 'Payment to receive', test: (i) => i.growth?.stage === 'payment' },
  { id: 'paid', label: 'Paid', test: (i) => i.growth?.stage === 'paid' },
  { id: 'lost', label: 'Not interested', test: (i) => i.growth?.stage === 'lost' },
  { id: 'all', label: 'All', test: (i) => !!i.offer },
];

/** WhatsApp wants the number with country code; Bangladeshi numbers often come without it. */
function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, '');
  const full = /^01\d{9}$/.test(digits) ? `88${digits}` : digits;
  return `https://wa.me/${full}`;
}

export function UnfinishedBookingsPage() {
  return (
    <UnfinishedList
      title="Unfinished bookings"
      description="People who typed something into the booking form but didn't book. Anyone who books later drops off this list. Those who saw the Growth Starter offer are under Under 4 lac."
      tabs={UNFINISHED_TABS}
      emptyTitle="No unfinished bookings"
      emptyDescription="When someone fills in the booking form but leaves before booking, they appear here."
    />
  );
}

/** People under 4 lac a month who saw the ৳8,000 Growth Starter offer instead of booking. */
export function GrowthLeadsPage() {
  return (
    <UnfinishedList
      title="Under 4 lac"
      description={`Their monthly sales were under 4 lac, so the booking form offered them Growth Starter (৳${GROWTH_STARTER_PRICE.toLocaleString('en-IN')}/month) instead. Call them about it.`}
      tabs={OFFER_TABS}
      growth
      emptyTitle="Nobody here yet"
      emptyDescription="When someone under 4 lac sees the Growth Starter offer, they appear here."
    />
  );
}

function UnfinishedList({
  title,
  description,
  tabs,
  emptyTitle,
  emptyDescription,
  growth = false,
}: {
  title: string;
  description: string;
  tabs: Tab[];
  emptyTitle: string;
  emptyDescription: string;
  /** Under 4 lac: rows can book a meeting, move to payment, or be marked not interested. */
  growth?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const first = tabs[0]!;
  const tab = tabs.find((t) => t.id === params.get('list')) ?? first;
  const dates = readDateRange(params);
  const query: UnfinishedListQuery = {
    q: params.get('q') ?? undefined,
    from: dates.from,
    to: dates.to,
    called: (params.get('called') as UnfinishedListQuery['called']) || undefined,
  };
  const { data, isPending, isPlaceholderData } = useQuery({
    queryKey: [...queryKey, query],
    queryFn: () =>
      api.get<{ items: UnfinishedBookingDto[]; total: number }>(
        `/unfinished-bookings${toQuery(query)}`,
      ),
    placeholderData: keepPreviousData,
    // New ones arrive while people browse, so keep the list fresh.
    refetchInterval: 60_000,
  });

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  }

  const [search, setSearch] = useState(query.q ?? '');
  useEffect(() => {
    const id = setTimeout(() => {
      if ((query.q ?? '') !== search) update({ q: search || null });
    }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const items = data?.items.filter(tab.test) ?? [];
  const filtered = !!(query.q || query.from || query.called);

  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_minmax(0,16rem)_minmax(0,11rem)]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-neutral-400"
            aria-hidden
          />
          <Input
            aria-label="Search unfinished bookings"
            placeholder="Search name, phone, business, website…"
            className="pl-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <DateRangeFilter value={dates} onChange={update} />
        <Select
          aria-label="Called or not"
          value={query.called ?? ''}
          onChange={(e) => update({ called: e.target.value || null })}
        >
          <option value="">Called or not</option>
          <option value="no">Not called yet</option>
          <option value="yes">Called</option>
        </Select>
      </div>
      <div
        role="group"
        aria-label="Which unfinished bookings"
        className="mb-4 inline-flex flex-wrap gap-1 rounded-xl border border-hud/20 bg-void/60 p-1"
      >
        {tabs.map((t) => {
          const count = data?.items.filter(t.test).length ?? 0;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab.id === t.id}
              onClick={() => update({ list: t.id === first.id ? null : t.id })}
              className={cn(
                'rounded-lg px-4 py-1.5 text-sm font-medium transition-colors',
                tab.id === t.id ? 'bg-hud/15 text-hud' : 'text-neutral-500 hover:text-neutral-950',
              )}
            >
              {t.label}
              {count > 0 && (
                <span className="ml-2 rounded-full bg-white px-1.5 text-xs text-neutral-600">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Card>
        {isPending ? (
          <PageLoader />
        ) : !items.length ? (
          <EmptyState
            icon={<Hourglass className="size-5" />}
            title={
              filtered
                ? 'Nobody matches these filters'
                : tab.id === first.id
                  ? emptyTitle
                  : 'Nobody in this list'
            }
            description={filtered ? 'Try a different search or dates.' : emptyDescription}
            action={
              filtered && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setParams(tab.id === first.id ? {} : { list: tab.id }, { replace: true });
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : (
          <ul className={cn('divide-y divide-black/[0.05]', isPlaceholderData && 'opacity-60')}>
            {items.map((item) => (
              <UnfinishedRow key={item.id} item={item} growth={growth} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function UnfinishedRow({ item, growth }: { item: UnfinishedBookingDto; growth: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [logging, setLogging] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const add = useMutation({
    mutationFn: () => api.post<{ leadId: string }>(`/unfinished-bookings/${item.id}/add-to-leads`),
    onSuccess: ({ leadId }) => {
      void refresh();
      void queryClient.invalidateQueries({ queryKey: ['leads'] });
      toast.success(item.existingLead ? 'Matched to their existing lead' : 'Added to leads', {
        action: { label: 'Open', onClick: () => void navigate(`/leads/${leadId}`) },
      });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/unfinished-bookings/${item.id}`),
    onSuccess: () => {
      void refresh();
      toast.success('Removed from the list');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const tel = `tel:${item.phone.replace(/[^\d+]/g, '')}`;
  const callable = isPhone(item.phone);
  const who = item.name || item.phone || 'this person';
  // What they first wrote for sales, when they ended up with something else.
  const firstSales = item.history.find((h) => h.field === 'monthlySales' && h.done && h.value);
  const changedSales =
    item.lowSales && firstSales && firstSales.value !== item.monthlySales ? firstSales.value : null;

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-neutral-900">
              {item.name || <span className="text-neutral-500">No name typed</span>}
            </span>
            {item.lowSales && (
              <Badge className="bg-amber-50 text-amber-700">Disqualified for revenue</Badge>
            )}
            {item.noWebsite && <Badge className="bg-sky-50 text-sky-700">No website</Badge>}
            {item.offer?.choice === 'interested' && (
              <Badge className="bg-emerald-50 text-emerald-700">Wants Growth Starter</Badge>
            )}
            {item.offer?.choice === 'budget_low' && (
              <Badge className="bg-orange-50 text-orange-700">Budget low</Badge>
            )}
            {item.offer && !item.offer.choice && (
              <Badge className="bg-neutral-100 text-neutral-700">Saw offer, no click</Badge>
            )}
            {item.growth && <GrowthBadge growth={item.growth} />}
            {item.attempted && (
              <Badge className="bg-neutral-100 text-neutral-700">Pressed Book</Badge>
            )}
            {item.existingLead && (
              <Link to={`/leads/${item.existingLead.id}`}>
                <Badge className="bg-amber-50 text-amber-700 hover:underline">
                  Already a lead: {item.existingLead.name}
                </Badge>
              </Link>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {callable && (
            <>
              <a href={tel} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
                <Phone className="size-3.5" aria-hidden />
                Call
              </a>
              <a
                href={whatsappLink(item.phone)}
                target="_blank"
                rel="noreferrer"
                className={buttonStyles({ variant: 'secondary', size: 'sm' })}
              >
                <MessageCircle className="size-3.5" aria-hidden />
                WhatsApp
              </a>
            </>
          )}
          {item.recordingId && (
            <Link
              to={`/recordings/${item.recordingId}`}
              className={buttonStyles({ variant: 'secondary', size: 'sm' })}
            >
              <PlayCircle className="size-3.5" aria-hidden />
              Watch recording
            </Link>
          )}
          <Can permission="leads:write">
            <Button size="sm" variant="secondary" onClick={() => setLogging(true)}>
              <PhoneCall className="size-3.5" aria-hidden />
              Log call
            </Button>
            {growth && callable && <GrowthActions item={item} />}
            {growth && item.leadId ? (
              <Link
                to={`/leads/${item.leadId}`}
                className={buttonStyles({ variant: 'secondary', size: 'sm' })}
              >
                <UserRound className="size-3.5" aria-hidden />
                Open lead
              </Link>
            ) : (
              callable &&
              !growth && (
                <Button size="sm" loading={add.isPending} onClick={() => add.mutate()}>
                  <UserPlus className="size-3.5" aria-hidden />
                  {item.existingLead ? 'Done, matched' : 'Add to leads'}
                </Button>
              )
            )}
            <Button
              size="icon"
              variant="danger-ghost"
              aria-label={`Remove ${who}`}
              title="Remove from the list"
              loading={remove.isPending}
              onClick={() =>
                confirm('Remove this from the list? This cannot be undone.') && remove.mutate()
              }
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </Can>
        </div>
      </div>
      {changedSales && (
        <p className="mt-2 text-sm text-neutral-700">
          Monthly sales: first wrote <strong>“{changedSales}”</strong>, ended up with{' '}
          <strong>{item.monthlySales ? `“${item.monthlySales}”` : 'nothing'}</strong>
        </p>
      )}
      <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {UNFINISHED_FIELDS.map((field) => (
          <div key={field} className={cn('min-w-0', field === 'message' && 'sm:col-span-full')}>
            <dt className="text-xs text-neutral-500">{FIELD_LABELS[field]}</dt>
            <dd className="text-sm break-words whitespace-pre-line text-neutral-800">
              {!item[field] ? (
                <span className="text-neutral-500">Not filled in</span>
              ) : field === 'phone' && callable ? (
                <a href={tel} className="font-medium text-hud tabular-nums hover:underline">
                  {item.phone}
                </a>
              ) : field === 'website' && isWebsite(item.website) ? (
                <a
                  href={websiteUrl(item.website) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline"
                >
                  {item.website}
                </a>
              ) : (
                item[field]
              )}
            </dd>
          </div>
        ))}
      </dl>
      {item.calls.length > 0 && (
        <div className="mt-3 rounded-xl bg-neutral-50 px-3.5 py-2.5">
          <p className="mb-1 text-xs font-medium text-neutral-500">Calls ({item.calls.length})</p>
          <ol className="space-y-1 text-sm">
            {[...item.calls].reverse().map((c, i) => (
              <li key={i} className="break-words text-neutral-800">
                <span className="font-medium">{callOutcomeLabels[c.outcome]}</span>
                {c.note && <>: {c.note}</>}
                <span className="ml-1.5 text-xs text-neutral-500">
                  {c.by} · {formatDateTime(c.at)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="mt-3 text-xs text-neutral-500">
        Started {formatDateTime(item.createdAt)}
        {item.startsAt && <> · Picked {formatDateTime(item.startsAt)}</>}
        {item.offer && <> · Saw the offer {formatDateTime(item.offer.shownAt)}</>}
        {item.offer?.choiceAt && <> · Pressed {formatDateTime(item.offer.choiceAt)}</>} · Left{' '}
        {formatRelative(item.updatedAt)}
      </p>
      <LogCallModal item={logging ? item : null} onClose={() => setLogging(false)} />
    </li>
  );
}

/** What happened on a call to someone who didn't finish booking. */
function LogCallModal({
  item,
  onClose,
}: {
  item: UnfinishedBookingDto | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={!!item}
      onClose={onClose}
      title={`Log a call with ${item?.name || item?.phone || 'them'}`}
      description="What happened. It moves to their lead if you add them to leads."
      className="sm:max-w-xl"
    >
      {item && <LogCallForm key={item.id} item={item} onClose={onClose} />}
    </Modal>
  );
}

function LogCallForm({ item, onClose }: { item: UnfinishedBookingDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: () => api.post(`/unfinished-bookings/${item.id}/calls`, { outcome, note }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      toast.success('Call logged');
      onClose();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (outcome) save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">What happened?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {callOutcomes.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={outcome === o}
              onClick={() => setOutcome(o)}
              className={cn(
                'rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors',
                outcome === o
                  ? 'border-neutral-950 bg-neutral-950 text-white'
                  : 'border-black/10 hover:border-black/25',
              )}
            >
              {callOutcomeLabels[o]}
            </button>
          ))}
        </div>
      </fieldset>
      <Field
        label="Notes"
        hint={
          outcome === 'other'
            ? 'Required: what happened.'
            : 'Optional: what they said, what to remember.'
        }
      >
        {(p) => (
          <Textarea
            {...p}
            rows={2}
            required={outcome === 'other'}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
      </Field>
      {save.isError && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorMessage(save.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!outcome} loading={save.isPending}>
          Log call
        </Button>
      </div>
    </form>
  );
}

const growthBadges: Record<GrowthProgressDto['stage'], { label: string; className: string }> = {
  meeting: { label: 'Meeting scheduled', className: 'bg-violet-50 text-violet-700' },
  payment: { label: 'Payment to receive', className: 'bg-amber-50 text-amber-800' },
  paid: { label: 'Paid', className: 'bg-emerald-50 text-emerald-700' },
  lost: { label: 'Not interested', className: 'bg-neutral-100 text-neutral-600' },
};

function GrowthBadge({ growth }: { growth: GrowthProgressDto }) {
  const { label, className } = growthBadges[growth.stage];
  return (
    <span title={`${growth.by} · ${formatDateTime(growth.at)}`}>
      <Badge className={className}>
        {label}
        {growth.stage === 'meeting' && growth.meetingAt && (
          <> · {formatDateTime(growth.meetingAt)}</>
        )}
      </Badge>
    </span>
  );
}

/**
 * Under 4 lac, after the first call: book a meeting, or they're ready to pay (straight away or
 * after the meeting), or not interested. Both of the first two make them a lead.
 */
function GrowthActions({ item }: { item: UnfinishedBookingDto }) {
  const queryClient = useQueryClient();
  const canLink = useCan('payments:link');
  const [meeting, setMeeting] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const stage = item.growth?.stage ?? null;

  const move = useMutation({
    mutationFn: (next: GrowthStage | null) =>
      api.post<{ leadId: string | null }>(`/unfinished-bookings/${item.id}/stage`, {
        stage: next,
      }),
    onSuccess: ({ leadId }, next) => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['leads'] });
      if (next === 'payment') {
        toast.success('Moved to Payment to receive');
        // Send them the link now, if you may make links.
        if (canLink && leadId) setLink(leadId);
      } else if (next === 'lost') toast.success('Marked not interested');
      else toast.success('Back to the call list');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <Can permission="leads:write">
      {(stage === null || stage === 'lost') && (
        <Button size="sm" variant="secondary" onClick={() => setMeeting(true)}>
          <CalendarPlus className="size-3.5" aria-hidden />
          Schedule meeting
        </Button>
      )}
      {(stage === null || stage === 'meeting' || stage === 'lost') && (
        <Button size="sm" loading={move.isPending} onClick={() => move.mutate('payment')}>
          <Banknote className="size-3.5" aria-hidden />
          Ready to pay
        </Button>
      )}
      {stage === 'payment' && canLink && item.leadId && (
        <Button size="sm" onClick={() => setLink(item.leadId)}>
          <Banknote className="size-3.5" aria-hidden />
          Payment link
        </Button>
      )}
      {stage !== 'lost' && stage !== 'paid' && (
        <Button
          size="sm"
          variant="ghost"
          loading={move.isPending}
          onClick={() => move.mutate('lost')}
        >
          <XCircle className="size-3.5" aria-hidden />
          Not interested
        </Button>
      )}
      {stage === 'lost' && (
        <Button size="sm" variant="ghost" onClick={() => move.mutate(null)}>
          Back to call list
        </Button>
      )}
      <GrowthMeetingModal item={meeting ? item : null} onClose={() => setMeeting(false)} />
      <NewLinkModal
        open={!!link}
        onClose={() => setLink(null)}
        initialClient={
          link
            ? {
                kind: 'lead',
                id: link,
                name: item.name,
                phone: item.phone,
                businessName: item.businessName,
              }
            : null
        }
        defaults={{
          purpose: 'advance_monthly',
          amount: GROWTH_STARTER_PRICE,
          detail: 'Growth Starter',
        }}
      />
    </Can>
  );
}

function GrowthMeetingModal({
  item,
  onClose,
}: {
  item: UnfinishedBookingDto | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={!!item}
      onClose={onClose}
      title={`Schedule a meeting with ${item?.name || item?.phone || 'them'}`}
      description="A Growth Starter meeting, on its own calendar: it never takes a website booking time. You host it. It makes them a Growth Starter lead, and they stay here under Meeting scheduled."
      className="sm:max-w-2xl"
    >
      {item && <GrowthMeetingForm key={item.id} item={item} onClose={onClose} />}
    </Modal>
  );
}

function GrowthMeetingForm({ item, onClose }: { item: UnfinishedBookingDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const save = useMutation({
    mutationFn: () =>
      api.post(`/unfinished-bookings/${item.id}/meeting`, { startsAt, notes: notes || undefined }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['leads'] });
      void queryClient.invalidateQueries({ queryKey: ['meetings'] });
      toast.success('Meeting scheduled');
      onClose();
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (startsAt) save.mutate();
      }}
      className="space-y-5"
    >
      <SlotPicker value={startsAt} onChange={setStartsAt} calendar="growth" />
      <Field label="Notes" hint="Optional: what to cover in the meeting.">
        {(p) => (
          <Textarea {...p} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        )}
      </Field>
      {save.isError && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorMessage(save.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!startsAt} loading={save.isPending}>
          Schedule meeting
        </Button>
      </div>
    </form>
  );
}
