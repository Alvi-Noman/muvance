import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { Link } from 'react-router';
import { paymentPurposeLabels, type LeadDto } from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { useCan } from '@/features/auth/auth';
import { formatDate, formatMoney } from '@/lib/format';
import { useMyLinks, usePayments } from './accounts-api';
import { NewLinkModal } from './PaymentModals';
import { PaymentStatusBadge } from './PaymentStatusBadge';

/**
 * A lead's payments, and a payment link made for them in one click. With Accounts access: all
 * their payments. With payment links only: the links you made for them.
 */
export function LeadPaymentsCard({ lead }: { lead: LeadDto }) {
  const canRead = useCan('accounts:read');
  const canLink = useCan('payments:link');
  if (canRead) return <PaymentsList lead={lead} />;
  if (canLink) return <PaymentsList lead={lead} mine />;
  return null;
}

function PaymentsList({ lead, mine = false }: { lead: LeadDto; mine?: boolean }) {
  const canWrite = useCan('payments:link');
  const [linking, setLinking] = useState(false);
  const all = usePayments({ leadId: lead.id, view: 'all', pageSize: 10 }, !mine);
  const own = useMyLinks(lead.id, mine);
  const data = mine ? undefined : all.data;
  const items = (mine ? own.data?.items : data?.items) ?? [];
  return (
    <Card>
      <CardHeader
        title="Payments"
        description={
          data?.summary.received.count
            ? `${formatMoney(data.summary.received.amount)} received`
            : undefined
        }
        action={
          canWrite && (
            <Button size="sm" variant="secondary" onClick={() => setLinking(true)}>
              <Link2 className="size-3.5" aria-hidden />
              Payment link
            </Button>
          )
        }
      />
      {items.length ? (
        <ul className="divide-y divide-black/[0.05]">
          {items.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate text-neutral-900">{paymentPurposeLabels[p.purpose]}</p>
                <p className="text-xs text-neutral-500">
                  {p.ref} · {formatDate(p.date)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-medium tabular-nums">
                  {p.amount != null ? formatMoney(p.amount) : '—'}
                </p>
                <PaymentStatusBadge payment={p} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-neutral-500">
          {mine ? 'You haven’t made a link for them yet.' : 'No payments yet.'}
        </p>
      )}
      <div className="border-t border-black/[0.06] px-5 py-2.5">
        <Link
          to={
            mine
              ? '/payment-links'
              : `/accounts?range=all&q=${encodeURIComponent(lead.phone || lead.name)}`
          }
          className="text-xs text-hud hover:underline"
        >
          {mine ? 'All your payment links' : 'Open in Accounts'}
        </Link>
      </div>
      <NewLinkModal
        open={linking}
        onClose={() => setLinking(false)}
        initialClient={{
          kind: 'lead',
          id: lead.id,
          name: lead.name,
          phone: lead.phone,
          businessName: lead.businessName,
        }}
      />
    </Card>
  );
}
