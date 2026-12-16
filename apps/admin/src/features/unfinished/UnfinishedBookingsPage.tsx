import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Hourglass, MessageCircle, Phone, PlayCircle, Trash2, UserPlus } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { isPhone, isWebsite, UNFINISHED_FIELDS, type UnfinishedBookingDto } from '@muvance/shared';
import { Button, buttonStyles } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge, EmptyState, PageHeader, PageLoader } from '@/components/ui/misc';
import { Can } from '@/features/auth/RequireAuth';
import { api, errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDateTime, formatRelative, formatTime, websiteUrl } from '@/lib/format';
import { FIELD_LABELS } from './field-labels';

const queryKey = ['unfinished-bookings'] as const;

/** Someone with no website and low sales is in both of those lists. Others are in neither. */
const TABS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'no-website', label: 'No website', test: (i) => i.noWebsite },
  { id: 'low-revenue', label: 'Disqualified for revenue', test: (i) => i.lowSales },
  { id: 'others', label: 'Others', test: (i) => !i.noWebsite && !i.lowSales },
] as const satisfies {
  id: string;
  label: string;
  test: (item: UnfinishedBookingDto) => boolean;
}[];

/** WhatsApp wants the number with country code; Bangladeshi numbers often come without it. */
function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, '');
  const full = /^01\d{9}$/.test(digits) ? `88${digits}` : digits;
  return `https://wa.me/${full}`;
}

export function UnfinishedBookingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get('list')) ?? TABS[0];
  const { data, isPending } = useQuery({
    queryKey,
    queryFn: () =>
      api.get<{ items: UnfinishedBookingDto[]; total: number }>('/unfinished-bookings'),
    // New ones arrive while people browse, so keep the list fresh.
    refetchInterval: 60_000,
  });

  const items = data?.items.filter(tab.test) ?? [];

  return (
    <>
      <PageHeader
        title="Unfinished bookings"
        description="People who typed something into the booking form but didn't book, with everything they typed. Anyone who books later drops off this list."
      />
      <div
        role="group"
        aria-label="Which unfinished bookings"
        className="mb-4 inline-flex flex-wrap gap-1 rounded-xl border border-hud/20 bg-void/60 p-1"
      >
        {TABS.map((t) => {
          const count = data?.items.filter(t.test).length ?? 0;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab.id === t.id}
              onClick={() => setParams(t.id === 'all' ? {} : { list: t.id }, { replace: true })}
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
            title={tab.id === 'all' ? 'No unfinished bookings' : 'Nobody in this list'}
            description="When someone fills in the booking form but leaves before booking, they appear here."
          />
        ) : (
          <ul className="divide-y divide-black/[0.05]">
            {items.map((item) => (
              <UnfinishedRow key={item.id} item={item} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function UnfinishedRow({ item }: { item: UnfinishedBookingDto }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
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
            {callable && (
              <Button size="sm" loading={add.isPending} onClick={() => add.mutate()}>
                <UserPlus className="size-3.5" aria-hidden />
                {item.existingLead ? 'Done, matched' : 'Add to leads'}
              </Button>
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
      {item.history.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-neutral-600 hover:text-neutral-900">
            Everything they typed, in order ({item.history.length})
          </summary>
          <ol className="mt-2 space-y-1 border-l border-black/10 pl-4">
            {item.history.map((h, i) => (
              <li key={i} className="break-words text-neutral-700">
                <span className="text-xs text-neutral-500 tabular-nums">{formatTime(h.at)}</span>{' '}
                {FIELD_LABELS[h.field]}:{' '}
                {h.value ? (
                  <span className="font-medium">“{h.value}”</span>
                ) : (
                  <span className="text-neutral-500">emptied it</span>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className="mt-3 text-xs text-neutral-500">
        {item.startsAt && <>Picked {formatDateTime(item.startsAt)} · </>}
        Left {formatRelative(item.updatedAt)}
      </p>
    </li>
  );
}
