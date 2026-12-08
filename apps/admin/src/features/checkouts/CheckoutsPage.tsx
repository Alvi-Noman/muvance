import { useState, type ReactNode } from 'react';
import { CircleCheck, MessageCircle, Phone, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { paymentMethodLabels, type LeadDto } from '@muvance/shared';
import { Button, buttonStyles } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, PageHeader, PageLoader } from '@/components/ui/misc';
import { useCan } from '@/features/auth/auth';
import { useCheckouts, useGuidelinePayment } from '@/features/leads/leads-api';
import { CopyGuidelineLinkButton } from '@/features/leads/OnboardingModals';
import { PaymentBadge, StageBadge } from '@/features/leads/stage-badges';
import { cn } from '@/lib/cn';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useFromHere } from '@/features/leads/back-link';

/** WhatsApp wants the number with country code; Bangladeshi numbers often come without it. */
function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, '');
  const full = /^01\d{9}$/.test(digits) ? `88${digits}` : digits;
  return `https://wa.me/${full}`;
}

const taka = (n: number) => `৳${n.toLocaleString('en-US')}`;

type Tab = 'toCheck' | 'abandoned' | 'payLater';

const tabs: { id: Tab; label: string; empty: { title: string; description: string } }[] = [
  {
    id: 'toCheck',
    label: 'Payments to check',
    empty: {
      title: 'No payments to check',
      description:
        'When someone pays on muvance.com/guideline and enters their transaction ID, it shows up here.',
    },
  },
  {
    id: 'abandoned',
    label: 'Abandoned checkouts',
    empty: {
      title: 'No abandoned checkouts',
      description:
        'People who open the guideline checkout but don’t pay within 30 minutes show up here.',
    },
  },
  {
    id: 'payLater',
    label: 'Pay after presentation',
    empty: {
      title: 'Nobody is paying later',
      description: 'People you agreed would pay after the presentation show up here.',
    },
  },
];

/** The Growth Guideline's money: payments to confirm, and checkouts to call back. */
export function CheckoutsPage() {
  const { data, isPending } = useCheckouts();
  const [tab, setTab] = useState<Tab>('toCheck');
  const current = tabs.find((t) => t.id === tab)!;
  const items = data?.[tab] ?? [];

  return (
    <>
      <PageHeader
        title="Guideline checkouts"
        description="The ৳2,500 Growth Guideline for early-stage businesses, paid at muvance.com/guideline. Confirm payments once the money arrives, and call people who left without paying: they can book the intake now and pay after the presentation."
        actions={<CopyGuidelineLinkButton />}
      />
      <div
        role="group"
        aria-label="Which checkouts"
        className="mb-4 inline-flex flex-wrap gap-1 rounded-xl border border-hud/20 bg-void/60 p-1"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'rounded-lg px-4 py-1.5 text-sm font-medium transition-colors',
              tab === t.id ? 'bg-hud/15 text-hud' : 'text-neutral-500 hover:text-neutral-950',
            )}
          >
            {t.label}
            {data && data[t.id].length > 0 && (
              <span className="ml-2 rounded-full bg-white px-1.5 text-xs text-neutral-600">
                {data[t.id].length}
              </span>
            )}
          </button>
        ))}
      </div>
      <Card>
        {isPending ? (
          <PageLoader />
        ) : !items.length ? (
          <EmptyState icon={<ShoppingBag className="size-5" />} {...current.empty} />
        ) : (
          <ul className="divide-y divide-black/[0.05]">
            {items.map((lead) => (
              <CheckoutRow key={lead.id} lead={lead} tab={tab} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function CheckoutRow({ lead, tab }: { lead: LeadDto; tab: Tab }) {
  const from = useFromHere('Checkouts');
  const canWrite = useCan('leads:write');
  const pay = useGuidelinePayment(lead.id);
  const g = lead.guideline;
  const tel = `tel:${lead.phone.replace(/[^\d+]/g, '')}`;

  let detail: ReactNode;
  if (tab === 'toCheck') {
    detail = (
      <>
        Says they paid <strong className="font-medium text-neutral-900">{taka(g.amount)}</strong>
        {g.method && <> by {paymentMethodLabels[g.method]}</>}
        {g.senderNumber && <> from {g.senderNumber}</>}
        {g.reference && (
          <>
            {' '}
            · Transaction{' '}
            <span className="font-mono text-neutral-900 select-all">{g.reference}</span>
          </>
        )}
      </>
    );
  } else if (tab === 'abandoned') {
    detail = g.checkoutStartedAt ? (
      <>Opened the checkout {formatRelative(g.checkoutStartedAt)} and didn&apos;t pay.</>
    ) : (
      'Didn’t pay.'
    );
  } else {
    detail = <>Pays {taka(g.amount)} after the presentation.</>;
  }

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              to={`/leads/${lead.id}`}
              state={from}
              className="font-medium text-neutral-900 hover:underline"
            >
              {lead.name}
            </Link>
            <a href={tel} className="text-sm font-medium text-hud tabular-nums hover:underline">
              {lead.phone}
            </a>
            <StageBadge stage={lead.stage} />
            {tab !== 'abandoned' && <PaymentBadge status={g.payment} />}
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            {[lead.businessName, lead.discovery.businessType].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1 text-sm text-neutral-600">{detail}</p>
          {g.checkoutStartedAt && tab !== 'abandoned' && (
            <p className="mt-1 text-xs text-neutral-500">
              Checkout {formatDateTime(g.checkoutStartedAt)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <a href={tel} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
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
          {canWrite && tab === 'toCheck' && (
            <>
              <Button
                size="sm"
                loading={pay.isPending}
                onClick={() =>
                  pay.mutate(
                    { status: 'paid' },
                    { onSuccess: () => toast.success(`${lead.name}'s payment confirmed`) },
                  )
                }
              >
                <CircleCheck className="size-3.5" aria-hidden />
                Confirm
              </Button>
              <Button
                size="sm"
                variant="danger-ghost"
                onClick={() =>
                  confirm(`Mark ${lead.name}'s payment as not received?`) &&
                  pay.mutate({ status: 'unpaid' })
                }
              >
                Not received
              </Button>
            </>
          )}
          {canWrite && tab === 'abandoned' && (
            <Button
              size="sm"
              loading={pay.isPending}
              onClick={() =>
                pay.mutate(
                  { status: 'pay_later' },
                  {
                    onSuccess: () =>
                      toast.success(`${lead.name} pays after the presentation`, {
                        description: 'Open the lead to schedule their intake meeting.',
                      }),
                  },
                )
              }
            >
              Pay after presentation
            </Button>
          )}
          <Link
            to={`/leads/${lead.id}`}
            state={from}
            className={buttonStyles({ variant: 'ghost', size: 'sm' })}
          >
            Open
          </Link>
        </div>
      </div>
    </li>
  );
}
