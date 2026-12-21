import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, Clock, Copy, FileText, ReceiptText } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { paymentPurposeLabels, txnMethodLabels, type PublicPaymentDto } from '@muvance/shared';
import { PayStep, type PayStepValues } from '@/components/PayStep';
import { api, errorMessage } from '@/lib/api';
import { Card, Label, Shell, Spinner, TextInput, formatDateTime, formatTaka } from '@/ui';

const paymentKey = (token: string) => ['payment', token] as const;

/** A payment link from Muvance: what it's for, the amount, and how to pay. */
export function LinkPage() {
  const { token = '' } = useParams();
  const queryClient = useQueryClient();
  const payment = useQuery({
    queryKey: paymentKey(token),
    queryFn: () => api.get<PublicPaymentDto>(`/pay/${token}`),
    // While the team checks it, the page turns into a receipt by itself.
    refetchInterval: (q) => (q.state.data?.status === 'submitted' ? 30_000 : false),
    retry: false,
  });
  const [amount, setAmount] = useState('');
  const pay = useMutation({
    mutationFn: (values: PayStepValues) =>
      api.post<PublicPaymentDto>(`/pay/${token}/pay`, {
        ...values,
        ...(payment.data?.amount == null && { amount: Number(amount) }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(paymentKey(token), data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  if (payment.isPending) {
    return (
      <Shell>
        <div className="flex justify-center py-20">
          <Spinner className="size-6 text-muted" />
        </div>
      </Shell>
    );
  }
  if (payment.error) {
    return (
      <Shell>
        <Card>
          <h1 className="text-xl font-semibold">Link not found</h1>
          <p className="mt-2 text-sm text-muted">{errorMessage(payment.error)}</p>
          <Link
            to="/"
            className="mt-5 inline-block text-sm font-medium text-accent hover:underline"
          >
            Pay without a link
          </Link>
        </Card>
      </Shell>
    );
  }

  const p = payment.data;
  const openAmount = p.amount == null;
  const shownAmount = p.amount ?? (Number(amount) || null);

  return (
    <Shell>
      <Card className="space-y-6">
        <Summary payment={p} />

        {p.status === 'paid' && (
          <Status
            icon={<Check className="size-5" />}
            tone="bg-emerald-50 text-emerald-700"
            title="Paid. Thank you!"
            body={`We received your payment${p.paidAt ? ` on ${formatDateTime(p.paidAt)}` : ''}.`}
          />
        )}
        {p.status === 'submitted' && (
          <Status
            icon={<Clock className="size-5" />}
            tone="bg-amber-50 text-amber-800"
            title="We’re checking your payment"
            body="We confirm it with the bank, usually within a few hours on working days. Your money receipt will be ready on this page. Keep this link."
          />
        )}
        {p.status === 'cancelled' && (
          <Status
            icon={<CircleAlert className="size-5" />}
            tone="bg-neutral-100 text-neutral-700"
            title="This link was cancelled"
            body="Please ask your Muvance contact for a new one."
          />
        )}
        {p.status === 'rejected' && (
          <Status
            icon={<CircleAlert className="size-5" />}
            tone="bg-red-50 text-red-700"
            title="We couldn’t find this payment"
            body={`${p.rejectReason ? `${p.rejectReason}. ` : ''}Check the transaction ID and try again, or contact your Muvance contact.`}
          />
        )}

        {(p.status === 'submitted' || p.status === 'paid') && (
          <dl className="divide-y divide-line rounded-2xl bg-canvas px-4 text-sm">
            {p.method && <Row label="Paid with" value={txnMethodLabels[p.method]} />}
            {p.trxId && <Row label="Transaction ID" value={p.trxId} mono />}
            {p.submittedAt && <Row label="Sent" value={formatDateTime(p.submittedAt)} />}
          </dl>
        )}

        {(p.status === 'requested' || p.status === 'rejected') && (
          <PayStep
            methods={p.methods}
            amount={shownAmount}
            reference={p.ref}
            amountField={
              openAmount && (
                <Label label="Amount you paid (৳)">
                  <TextInput
                    required
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                  />
                </Label>
              )
            }
            submitting={pay.isPending}
            error={pay.error ? errorMessage(pay.error) : null}
            onSubmit={(values) => pay.mutate(values)}
          />
        )}

        {p.status !== 'cancelled' && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              to={`/p/${p.token}/receipt`}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl sm:flex-1 bg-white text-[15px] font-medium ring-1 ring-line hover:bg-neutral-50"
            >
              {p.status === 'paid' ? (
                <ReceiptText className="size-4" aria-hidden />
              ) : (
                <FileText className="size-4" aria-hidden />
              )}
              {p.status === 'paid' ? 'Download money receipt' : 'Download invoice'}
            </Link>
            <CopyLink />
          </div>
        )}
      </Card>
    </Shell>
  );
}

function Summary({ payment: p }: { payment: PublicPaymentDto }) {
  return (
    <div>
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{p.ref}</p>
      <p className="mt-2 text-sm text-muted">
        {paymentPurposeLabels[p.purpose]}
        {p.detail && ` · ${p.detail}`}
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
        {p.amount != null ? formatTaka(p.amount) : 'Enter the amount'}
      </h1>
      {p.clientName && (
        <p className="mt-1 text-sm text-muted">
          For {p.clientName}
          {p.businessName && ` · ${p.businessName}`}
        </p>
      )}
    </div>
  );
}

function Status({
  icon,
  tone,
  title,
  body,
}: {
  icon: ReactNode;
  tone: string;
  title: string;
  body: string;
}) {
  return (
    <div className={`flex gap-3 rounded-2xl p-4 ${tone}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-sm opacity-90">{body}</p>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className={mono ? 'font-mono font-medium' : 'font-medium'}>{value}</dd>
    </div>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-[15px] font-medium ring-1 ring-line hover:bg-neutral-50"
    >
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      {copied ? 'Copied' : 'Copy link'}
    </button>
  );
}
