import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, PanelsTopLeft, Phone } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import type { LeadDto, LeadListQuery } from '@muvance/shared';
import { Button, buttonStyles } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { EmptyState, PageHeader, Spinner } from '@/components/ui/misc';
import { Can } from '@/features/auth/RequireAuth';
import { useFromHere } from '@/features/leads/back-link';
import { NextStepHint } from '@/features/leads/FollowUpTools';
import { useLeads } from '@/features/leads/leads-api';
import { StageBadge } from '@/features/leads/stage-badges';
import { api, toQuery } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDate, formatDay, formatTime } from '@/lib/format';
import { ReferenceLink } from './ReferenceLink';

const PAGE_SIZE = 25;

const tabs = [
  { key: 'active', label: 'Active', query: { excludeLost: 'true' } },
  { key: 'won', label: 'Clients', query: { stage: 'won' } },
  { key: 'lost', label: 'Lost', query: { stage: 'lost' } },
  { key: 'all', label: 'All', query: {} },
] as const satisfies { key: string; label: string; query: Partial<LeadListQuery> }[];

/** People who booked a call on webfolio.muvance.com, for the 10k website service. */
export function WebsiteLeadsPage() {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((t) => t.key === params.get('tab')) ?? tabs[0];
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query: LeadListQuery = {
    list: 'webfolio',
    ...tab.query,
    q: q || undefined,
    sort: '-createdAt',
    page,
    pageSize: PAGE_SIZE,
  };
  const leads = useLeads(query);
  const from = useFromHere('10k Website leads');

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    if (!('page' in changes)) next.delete('page');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  const [search, setSearch] = useState(q);
  useEffect(() => {
    if (search === q) return;
    const id = setTimeout(() => update({ q: search || null }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const items = leads.data?.items ?? [];
  const pages = Math.max(1, Math.ceil((leads.data?.total ?? 0) / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="10k Website leads"
        description="People who booked a call on webfolio.muvance.com. Kept apart from the main leads, with their own calendar in Meetings."
        actions={
          <Can permission="leads:export">
            <a
              href={api.url(
                `/leads/export.csv${toQuery({ ...query, page: undefined, pageSize: undefined })}`,
              )}
              className={buttonStyles({ variant: 'secondary' })}
            >
              <Download className="size-4" aria-hidden />
              Export CSV
            </a>
          </Can>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div
          role="group"
          aria-label="Which leads"
          className="inline-flex max-w-full gap-1 self-start overflow-x-auto rounded-xl border border-hud/20 bg-void/60 p-1"
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={t === tab}
              onClick={() => update({ tab: t.key === 'active' ? null : t.key })}
              className={cn(
                'shrink-0 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors',
                t === tab ? 'bg-hud/15 text-hud' : 'text-neutral-500 hover:text-neutral-950',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Input
          aria-label="Search 10k Website leads"
          placeholder="Search name, business or phone"
          className="sm:max-w-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <Card className="overflow-hidden">
        {leads.isPending ? (
          <div className="grid h-64 place-items-center">
            <Spinner />
          </div>
        ) : leads.isError ? (
          <EmptyState title="Couldn't load these leads" description="Please try again." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<PanelsTopLeft className="size-5" />}
            title={q || tab.key !== 'active' ? 'Nobody here' : 'No website leads yet'}
            description={
              q || tab.key !== 'active'
                ? 'Try another tab or search.'
                : 'When someone books a call on webfolio.muvance.com, they appear here.'
            }
          />
        ) : (
          <ul
            className={cn('divide-y divide-black/[0.05]', leads.isPlaceholderData && 'opacity-60')}
          >
            {items.map((lead) => (
              <Row key={lead.id} lead={lead} from={from} />
            ))}
          </ul>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-black/[0.06] px-5 py-3 text-sm text-neutral-500">
            <span>
              Page {page} of {pages}
            </span>
            <div className="flex gap-1">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => update({ page: String(page - 1) })}
              >
                <ChevronLeft className="size-4" aria-hidden />
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pages}
                onClick={() => update({ page: String(page + 1) })}
              >
                Next
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}

function Row({ lead, from }: { lead: LeadDto; from: ReturnType<typeof useFromHere> }) {
  const bookedAt = lead.webfolio?.bookedAt ?? lead.createdAt;
  return (
    <li className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_9rem_9rem] md:items-center">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <Link to={`/leads/${lead.id}`} state={from} className="font-medium hover:underline">
            {lead.name}
          </Link>
          {lead.stage !== 'website_lead' && <StageBadge stage={lead.stage} />}
        </p>
        <p className="truncate text-neutral-500">{lead.businessName || 'No business name'}</p>
        <a
          href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
          className="mt-0.5 inline-flex items-center gap-1 text-neutral-600 tabular-nums hover:text-neutral-950"
        >
          <Phone className="size-3.5" aria-hidden />
          {lead.phone}
        </a>
      </div>
      <div className="min-w-0">
        <p className="text-xs text-neutral-400">Reference website</p>
        {lead.webfolio?.reference ? (
          <ReferenceLink reference={lead.webfolio.reference} />
        ) : (
          <p className="text-neutral-400">None given</p>
        )}
      </div>
      <div>
        <p className="text-xs text-neutral-400">Next call</p>
        {lead.nextMeetingAt ? (
          <p className="font-medium">
            {formatTime(lead.nextMeetingAt)}
            <span className="block text-xs font-normal text-neutral-500">
              {formatDay(lead.nextMeetingAt)}
            </span>
          </p>
        ) : (
          <p className="text-neutral-400">—</p>
        )}
        <NextStepHint lead={lead} />
      </div>
      <div>
        <p className="text-xs text-neutral-400">Booked on</p>
        <p className="text-neutral-700">
          {formatDate(bookedAt)}
          <span className="block text-xs text-neutral-500 tabular-nums">
            {formatTime(bookedAt)}
          </span>
        </p>
      </div>
    </li>
  );
}
