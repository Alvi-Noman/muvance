import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Landmark,
  Link2,
  Plus,
  Search,
  Wallet,
} from 'lucide-react';
import { useSearchParams } from 'react-router';
import {
  paymentPurposeLabels,
  paymentPurposes,
  paymentSourceLabels,
  paymentSources,
  paymentViews,
  txnMethodLabels,
  type PaymentDto,
  type PaymentListQuery,
  type PaymentPurpose,
  type PaymentSource,
  type PaymentView,
} from '@muvance/shared';
import { Button, buttonStyles } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DateRangeFilter, readDateRange } from '@/components/ui/DateRangeFilter';
import { Input, Select } from '@/components/ui/Field';
import { EmptyState, PageHeader, Spinner } from '@/components/ui/misc';
import { Can } from '@/features/auth/RequireAuth';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import { paymentsQueryString, usePayments } from './accounts-api';
import {
  AddTransactionModal,
  NewLinkModal,
  PaymentDetailModal,
  PaymentMethodsModal,
} from './PaymentModals';
import { PaymentStatusBadge } from './PaymentStatusBadge';

const PAGE_SIZE = 50;

const viewLabels: Record<PaymentView, string> = {
  all: 'All',
  to_confirm: 'To confirm',
  unpaid: 'Unpaid links',
  received: 'Received',
  out: 'Money out',
  closed: 'Not received / cancelled',
};

export function AccountsPage() {
  const [params, setParams] = useSearchParams();
  const dates = readDateRange(params, 'this_month');
  const view = (paymentViews as readonly string[]).includes(params.get('view') ?? '')
    ? (params.get('view') as PaymentView)
    : 'all';
  const query: PaymentListQuery = {
    view,
    q: params.get('q') ?? undefined,
    from: dates.from,
    to: dates.to,
    purpose: (params.get('purpose') as PaymentPurpose) || undefined,
    source: (params.get('source') as PaymentSource) || undefined,
    page: Number(params.get('page') ?? 1),
    pageSize: PAGE_SIZE,
  };
  const payments = usePayments(query);
  const [linking, setLinking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [methods, setMethods] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in changes)) next.delete('page');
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

  const items = payments.data?.items ?? [];
  const total = payments.data?.total ?? 0;
  const summary = payments.data?.summary;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const open: PaymentDto | null = items.find((p) => p.id === openId) ?? null;
  const filtered = !!(query.q || query.purpose || query.source);

  return (
    <>
      <PageHeader
        title="Accounts"
        description="Payments from clients, payment links, and money in and out."
        actions={
          <>
            <Button variant="secondary" onClick={() => setMethods(true)}>
              <Landmark className="size-4" aria-hidden />
              Payment methods
            </Button>
            <a
              href={api.url(
                `/accounts/payments/export.csv${paymentsQueryString({ ...query, page: undefined, pageSize: undefined })}`,
              )}
              className={buttonStyles({ variant: 'secondary' })}
            >
              <Download className="size-4" aria-hidden />
              Export CSV
            </a>
            <Can permission="accounts:write">
              <Button variant="secondary" onClick={() => setAdding(true)}>
                <Plus className="size-4" aria-hidden />
                Add transaction
              </Button>
            </Can>
            <Can permission="payments:link">
              <Button onClick={() => setLinking(true)}>
                <Link2 className="size-4" aria-hidden />
                New payment link
              </Button>
            </Can>
          </>
        }
      />

      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,16rem)_1fr_repeat(2,minmax(0,12rem))]">
        <DateRangeFilter value={dates} onChange={update} />
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-neutral-400"
            aria-hidden
          />
          <Input
            aria-label="Search payments"
            placeholder="Search client, phone, transaction ID, MVP number…"
            className="pl-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          aria-label="Purpose"
          value={query.purpose ?? ''}
          onChange={(e) => update({ purpose: e.target.value || null })}
        >
          <option value="">Every purpose</option>
          {paymentPurposes.map((p) => (
            <option key={p} value={p}>
              {paymentPurposeLabels[p]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Came from"
          value={query.source ?? ''}
          onChange={(e) => update({ source: e.target.value || null })}
        >
          <option value="">From anywhere</option>
          {paymentSources.map((s) => (
            <option key={s} value={s}>
              {paymentSourceLabels[s]}
            </option>
          ))}
        </Select>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Received" value={summary?.received} tone="text-emerald-700" />
        <Tile
          label="To confirm"
          value={summary?.toConfirm}
          tone="text-amber-700"
          onClick={() => update({ view: 'to_confirm' })}
        />
        <Tile
          label="Unpaid links"
          value={summary?.unpaid}
          onClick={() => update({ view: 'unpaid' })}
        />
        <Tile label="Money out" value={summary?.spent} tone="text-violet-700" />
        <Tile
          label="Net"
          value={
            summary && {
              amount: summary.received.amount - summary.spent.amount,
              count: null,
            }
          }
          className="col-span-2 lg:col-span-1"
        />
      </div>

      <div
        role="group"
        aria-label="Which payments"
        className="mb-3 inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-hud/20 bg-void/60 p-1"
      >
        {paymentViews.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => update({ view: v === 'all' ? null : v })}
            className={cn(
              'shrink-0 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors',
              view === v ? 'bg-hud/15 text-hud' : 'text-neutral-500 hover:text-neutral-950',
            )}
          >
            {viewLabels[v]}
            {v === 'to_confirm' && !!summary?.toConfirm.count && (
              <span className="ml-2 rounded-full bg-amber-500 px-1.5 text-xs text-white">
                {summary.toConfirm.count}
              </span>
            )}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {payments.isPending ? (
          <div className="grid h-64 place-items-center">
            <Spinner />
          </div>
        ) : !items.length ? (
          <EmptyState
            icon={<Wallet className="size-5" />}
            title={filtered ? 'Nothing matches these filters' : 'Nothing here for these dates'}
            description="Payment links you make, payments clients send on pay.muvance.com, and transactions you add show up here."
          />
        ) : (
          <>
            <table
              className={cn(
                'hidden w-full text-sm md:table',
                payments.isPlaceholderData && 'opacity-60',
              )}
            >
              <thead>
                <tr className="border-b border-black/[0.06] text-left text-xs font-medium text-neutral-500">
                  <th className="py-3 pr-4 pl-5">Date</th>
                  <th className="py-3 pr-4">Client</th>
                  <th className="py-3 pr-4">For</th>
                  <th className="py-3 pr-4 text-right">Amount</th>
                  <th className="hidden py-3 pr-4 lg:table-cell">Paid with</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="hidden py-3 pr-5 xl:table-cell">From</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setOpenId(p.id)}
                    className="cursor-pointer border-b border-black/[0.04] transition-colors last:border-0 hover:bg-neutral-50"
                  >
                    <td className="py-3 pr-4 pl-5 whitespace-nowrap">
                      <p className="text-neutral-800">{formatDate(p.date)}</p>
                      <p className="text-xs text-neutral-500 tabular-nums">
                        {p.ref} · {formatTime(p.date)}
                      </p>
                    </td>
                    <td className="max-w-52 py-3 pr-4">
                      {p.direction === 'out' ? (
                        <span className="text-neutral-400">—</span>
                      ) : (
                        <>
                          <p className="truncate font-medium text-neutral-900">
                            {p.client.name || <span className="text-neutral-400">No client</span>}
                          </p>
                          <p className="truncate text-xs text-neutral-500">
                            {p.client.businessName || p.client.phone}
                            {!p.client.leadId && p.client.name && (
                              <span className="text-amber-600"> · not linked</span>
                            )}
                          </p>
                        </>
                      )}
                    </td>
                    <td className="max-w-60 py-3 pr-4">
                      <p className="truncate text-neutral-800">
                        {p.direction === 'out' ? p.detail : paymentPurposeLabels[p.purpose]}
                      </p>
                      {p.direction === 'in' && p.detail && (
                        <p className="truncate text-xs text-neutral-500">{p.detail}</p>
                      )}
                    </td>
                    <td
                      className={cn(
                        'py-3 pr-4 text-right font-medium whitespace-nowrap tabular-nums',
                        p.direction === 'out' && 'text-violet-700',
                      )}
                    >
                      {p.amount == null
                        ? '—'
                        : `${p.direction === 'out' ? '−' : ''}${formatMoney(p.amount)}`}
                    </td>
                    <td className="hidden max-w-44 py-3 pr-4 lg:table-cell">
                      <p className="text-neutral-700">
                        {p.method ? txnMethodLabels[p.method] : '—'}
                      </p>
                      {p.trxId && (
                        <p className="truncate font-mono text-xs text-neutral-500">{p.trxId}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <PaymentStatusBadge payment={p} />
                    </td>
                    <td className="hidden py-3 pr-5 text-xs text-neutral-500 xl:table-cell">
                      {p.direction === 'out' ? 'Added by hand' : paymentSourceLabels[p.source]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="divide-y divide-black/[0.05] md:hidden">
              {items.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(p.id)}
                    className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left hover:bg-neutral-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {p.direction === 'out' ? p.detail : p.client.name || 'No client'}
                      </p>
                      <p className="truncate text-xs text-neutral-500">
                        {p.direction === 'in' && `${paymentPurposeLabels[p.purpose]} · `}
                        {p.ref} · {formatDate(p.date)}
                      </p>
                      <PaymentStatusBadge payment={p} />
                    </div>
                    <p
                      className={cn(
                        'shrink-0 font-medium tabular-nums',
                        p.direction === 'out' && 'text-violet-700',
                      )}
                    >
                      {p.amount == null
                        ? '—'
                        : `${p.direction === 'out' ? '−' : ''}${formatMoney(p.amount)}`}
                    </p>
                  </button>
                </li>
              ))}
            </ul>

            {pages > 1 && (
              <div className="flex items-center justify-between border-t border-black/[0.06] px-5 py-3 text-sm text-neutral-500">
                <span>
                  Page {query.page} of {pages}
                </span>
                <div className="flex gap-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={query.page! <= 1}
                    onClick={() => update({ page: String(query.page! - 1) })}
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={query.page! >= pages}
                    onClick={() => update({ page: String(query.page! + 1) })}
                  >
                    Next
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <NewLinkModal open={linking} onClose={() => setLinking(false)} />
      <AddTransactionModal open={adding} onClose={() => setAdding(false)} />
      <PaymentMethodsModal open={methods} onClose={() => setMethods(false)} />
      <PaymentDetailModal payment={open} onClose={() => setOpenId(null)} />
    </>
  );
}

function Tile({
  label,
  value,
  tone,
  onClick,
  className,
}: {
  label: string;
  value: { amount: number; count: number | null } | undefined | null;
  tone?: string;
  onClick?: () => void;
  className?: string;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick && { type: 'button' as const, onClick })}
      className={cn(
        'hud-panel rounded-2xl px-4 py-3 text-left',
        onClick && 'transition-colors hover:border-hud/50',
        className,
      )}
    >
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={cn('mt-1 text-xl font-semibold tabular-nums', tone ?? 'text-neutral-950')}>
        {value ? formatMoney(value.amount) : '—'}
      </p>
      {value?.count != null && (
        <p className="text-xs text-neutral-500">
          {value.count} {value.count === 1 ? 'payment' : 'payments'}
        </p>
      )}
    </Tag>
  );
}
