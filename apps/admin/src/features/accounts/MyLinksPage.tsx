import { useState } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
import { paymentPurposeLabels, type PaymentDto } from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, PageHeader, PageLoader } from '@/components/ui/misc';
import { formatDate, formatMoney } from '@/lib/format';
import { useMyLinks } from './accounts-api';
import { NewLinkModal } from './PaymentModals';
import { PaymentStatusBadge } from './PaymentStatusBadge';

/**
 * For people given payment links without Accounts: make a link, and follow the ones you made.
 * Confirming payments stays in Accounts.
 */
export function MyLinksPage() {
  const { data, isPending } = useMyLinks();
  const [linking, setLinking] = useState(false);
  const items = data?.items ?? [];

  return (
    <>
      <PageHeader
        title="Payment links"
        description="Make a Muvance Pay link for a client and send it. You see the links you made; Accounts confirms the payments."
        actions={
          <Button onClick={() => setLinking(true)}>
            <Link2 className="size-4" aria-hidden />
            New payment link
          </Button>
        }
      />
      <Card>
        {isPending ? (
          <PageLoader />
        ) : !items.length ? (
          <EmptyState
            icon={<Link2 className="size-5" />}
            title="No links yet"
            description="Links you make show here, with whether the client has paid."
          />
        ) : (
          <ul className="divide-y divide-black/[0.05]">
            {items.map((p) => (
              <LinkRow key={p.id} payment={p} />
            ))}
          </ul>
        )}
      </Card>
      <NewLinkModal open={linking} onClose={() => setLinking(false)} />
    </>
  );
}

function LinkRow({ payment: p }: { payment: PaymentDto }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(p.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-neutral-900">
          {p.client.name || p.client.phone || 'Client'}
          {p.client.businessName && (
            <span className="font-normal text-neutral-500"> · {p.client.businessName}</span>
          )}
        </p>
        <p className="truncate text-sm text-neutral-600">
          {paymentPurposeLabels[p.purpose]}
          {p.detail && ` · ${p.detail}`}
        </p>
        <p className="text-xs text-neutral-500">
          {p.ref} · {formatDate(p.createdAt)}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <div className="text-right">
          <p className="font-medium tabular-nums">
            {p.amount != null ? formatMoney(p.amount) : 'Client types it'}
          </p>
          <PaymentStatusBadge payment={p} />
        </div>
        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          {copied ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
      </div>
    </li>
  );
}
