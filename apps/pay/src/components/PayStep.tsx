import { useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  mfsActionLabels,
  type MfsAccount,
  type OnlinePaymentMethod,
  type PublicPaymentMethods,
} from '@muvance/shared';
import { cn } from '@/lib/cn';
import { Alert, Button, Label, TextArea, TextInput, formatTaka } from '@/ui';

type Method = OnlinePaymentMethod;

export type PayStepValues = { method: Method; trxId: string; note: string };

const methodLabels: Record<Method, string> = {
  bangla_qr: 'Bangla QR',
  bank: 'Bank transfer',
  bkash: 'bKash',
  nagad: 'Nagad',
};

/**
 * On a phone a QR on the same screen can't be scanned, so ways that only need a number to copy
 * come first there. On a computer the QR is quickest: scan it with the phone.
 */
const PHONE_ORDER: Method[] = ['bank', 'bkash', 'nagad', 'bangla_qr'];
const COMPUTER_ORDER: Method[] = ['bangla_qr', 'bank', 'bkash', 'nagad'];

function isPhone() {
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  );
}

/**
 * How to pay (bank transfer, bKash, Nagad or Bangla QR), then the transaction id from their app.
 * The team checks and confirms; the receipt is ready after that.
 */
export function PayStep({
  methods,
  amount,
  reference,
  amountField,
  showNote = true,
  submitting,
  error,
  onSubmit,
}: {
  methods: PublicPaymentMethods;
  /** What to pay, when known. */
  amount: number | null;
  /** The payment's number (MVP-1001), for the reference box in their app. */
  reference?: string;
  /** Shown above the transaction id when the client types the amount. */
  amountField?: ReactNode;
  showNote?: boolean;
  submitting: boolean;
  error: string | null;
  onSubmit: (values: PayStepValues) => void;
}) {
  const [phone] = useState(isPhone);
  const on: Record<Method, boolean> = {
    bangla_qr: !!methods.qr,
    bank: !!methods.bank,
    bkash: !!methods.bkash,
    nagad: !!methods.nagad,
  };
  const available = (phone ? PHONE_ORDER : COMPUTER_ORDER).filter((m) => on[m]);
  const [method, setMethod] = useState<Method>(available[0] ?? 'bangla_qr');
  const [trxId, setTrxId] = useState('');
  const [note, setNote] = useState('');

  if (!available.length) {
    return (
      <Alert>
        Online payment isn&apos;t set up yet. Please contact your Muvance contact to pay.
      </Alert>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ method, trxId: trxId.trim(), note: note.trim() });
  };
  const howMuch = amount ? formatTaka(amount) : 'the amount';

  return (
    <form onSubmit={submit} className="space-y-6">
      {available.length > 1 && (
        <div>
          <p className="mb-2 text-sm font-medium">How do you want to pay?</p>
          <div role="group" aria-label="How to pay" className="grid grid-cols-2 gap-2">
            {available.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={method === m}
                onClick={() => setMethod(m)}
                className={cn(
                  'h-11 rounded-xl text-sm font-medium ring-1 transition',
                  method === m
                    ? 'bg-ink text-white ring-ink'
                    : 'bg-white ring-line hover:bg-neutral-50',
                )}
              >
                {methodLabels[m]}
              </button>
            ))}
          </div>
          {phone && on.bangla_qr && available[0] !== 'bangla_qr' && (
            <p className="mt-2 text-xs text-muted">
              Paying on this phone? Copy the number and pay in your app. No scanning needed.
            </p>
          )}
        </div>
      )}

      {method === 'bangla_qr' && methods.qr && (
        <div className="space-y-4">
          <div className="flex flex-col items-center rounded-2xl bg-canvas p-5 text-center">
            <img
              src={methods.qr.imageUrl}
              alt="Bangla QR code for Muvance"
              className="size-56 rounded-xl bg-white object-contain p-2 ring-1 ring-line"
            />
            <p className="mt-3 text-sm font-medium">{methods.qr.accountName}</p>
            {methods.qr.bankName && <p className="text-xs text-muted">{methods.qr.bankName}</p>}
            <a
              href={methods.qr.imageUrl}
              download="muvance-bangla-qr.png"
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
            >
              <Download className="size-4" aria-hidden />
              Save QR to your phone
            </a>
          </div>
          <ol className="space-y-2 text-sm text-ink/80">
            <Step n={1}>
              Open any bank app, bKash, Nagad or other MFS app and choose <b>Scan QR</b>.
              <span className="block text-xs text-muted">
                যে কোনো ব্যাংক অ্যাপ অথবা MFS থেকে স্ক্যান করে পেমেন্ট করুন। On this phone? Save the
                QR, then pick it from your gallery in the app.
              </span>
            </Step>
            <Step n={2}>
              Pay <b>{howMuch}</b>. The app shows the name <b>{methods.qr.accountName}</b>.
            </Step>
            <Step n={3}>Copy the transaction ID from the app and enter it below.</Step>
          </ol>
        </div>
      )}

      {method === 'bank' && methods.bank && (
        <div className="space-y-4">
          <dl className="divide-y divide-line rounded-2xl bg-canvas px-4 text-sm">
            <Detail label="Bank" value={methods.bank.bankName} />
            <Detail label="Account name" value={methods.bank.accountName} copy />
            <Detail label="Account number" value={methods.bank.accountNo} copy />
            {methods.bank.branch && <Detail label="Branch" value={methods.bank.branch} />}
            {methods.bank.routingNo && (
              <Detail label="Routing number" value={methods.bank.routingNo} copy />
            )}
          </dl>
          <ol className="space-y-2 text-sm text-ink/80">
            <Step n={1}>
              In your bank app, send <b>{howMuch}</b> to this account (NPSB / fund transfer).
              {reference && (
                <span className="block text-xs text-muted">
                  In the reference or remarks box, write <b>{reference}</b>.
                </span>
              )}
            </Step>
            <Step n={2}>Copy the transaction ID or reference and enter it below.</Step>
          </ol>
        </div>
      )}

      {method === 'bkash' && methods.bkash && (
        <MfsPanel name="bKash" account={methods.bkash} howMuch={howMuch} reference={reference} />
      )}
      {method === 'nagad' && methods.nagad && (
        <MfsPanel name="Nagad" account={methods.nagad} howMuch={howMuch} reference={reference} />
      )}

      {amountField}

      <Label label="Transaction ID" hint="From your bank or MFS app after paying, e.g. 8N7A6D5RT2.">
        <TextInput
          required
          minLength={4}
          maxLength={60}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={trxId}
          onChange={(e) => setTrxId(e.target.value)}
        />
      </Label>
      {showNote && (
        <Label label="Note" optional>
          <TextArea
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Label>
      )}
      {error && <Alert>{error}</Alert>}
      <Button type="submit" loading={submitting} className="w-full">
        I&apos;ve paid{amount ? ` ${formatTaka(amount)}` : ''}
      </Button>
      <p className="text-center text-xs text-muted">
        We check every payment. Your money receipt is ready as soon as we confirm it.
      </p>
    </form>
  );
}

/** A bKash or Nagad number to copy, and what to press in the app. */
function MfsPanel({
  name,
  account,
  howMuch,
  reference,
}: {
  name: string;
  account: MfsAccount;
  howMuch: string;
  reference?: string;
}) {
  const action = mfsActionLabels[account.type];
  return (
    <div className="space-y-4">
      <dl className="divide-y divide-line rounded-2xl bg-canvas px-4 text-sm">
        <Detail label={`${name} number`} value={account.number} copy />
        {account.accountName && <Detail label="Name" value={account.accountName} />}
        <Detail
          label="Account type"
          value={account.type === 'merchant' ? 'Merchant' : 'Personal'}
        />
      </dl>
      <ol className="space-y-2 text-sm text-ink/80">
        <Step n={1}>
          Copy the number above, open the {name} app and choose <b>{action}</b>.
        </Step>
        <Step n={2}>
          Paste the number and pay <b>{howMuch}</b>
          {account.accountName && (
            <>
              . The app shows the name <b>{account.accountName}</b>
            </>
          )}
          .
          {reference && (
            <span className="block text-xs text-muted">
              If the app asks for a reference, write <b>{reference}</b>.
            </span>
          )}
        </Step>
        <Step n={3}>Copy the transaction ID (TrxID) from the app and enter it below.</Step>
      </ol>
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-medium text-white">
        {n}
      </span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

function Detail({ label, value, copy }: { label: string; value: string; copy?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className="flex items-center gap-2 text-right font-medium">
        <span className="tabular-nums">{value}</span>
        {copy && (
          <button
            type="button"
            aria-label={`Copy ${label.toLowerCase()}`}
            onClick={async () => {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="grid size-7 place-items-center rounded-lg text-muted hover:bg-white"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          </button>
        )}
      </dd>
    </div>
  );
}
