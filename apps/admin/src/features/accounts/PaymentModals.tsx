import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
  mfsAccountTypes,
  paymentPurposeLabels,
  paymentPurposes,
  paymentSourceLabels,
  txnMethodLabels,
  txnMethods,
  type LeadListDto,
  type PaymentDirection,
  type PaymentDto,
  type PaymentPurpose,
  type PaymentSettingsDto,
  type TxnMethod,
} from '@muvance/shared';
import { Button, buttonStyles } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Badge } from '@/components/ui/misc';
import { Modal } from '@/components/ui/Modal';
import { useCan } from '@/features/auth/auth';
import { api, errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMoney } from '@/lib/format';
import {
  useCreateLink,
  useCreateTransaction,
  useDeletePayment,
  useDuplicates,
  usePaymentSettings,
  useSavePaymentSettings,
  useUpdatePayment,
} from './accounts-api';
import { PaymentStatusBadge } from './PaymentStatusBadge';

/* ------------------------------------------------------------------ */
/* Picking a client                                                    */
/* ------------------------------------------------------------------ */

export type ClientChoice =
  | { kind: 'lead'; id: string; name: string; phone: string; businessName: string }
  | { kind: 'new'; name: string; phone: string; businessName: string };

const emptyNew: ClientChoice = { kind: 'new', name: '', phone: '', businessName: '' };

/** Search the leads by name, business or phone; or type someone who isn't in the CRM. */
function ClientPicker({
  value,
  onChange,
  optional,
}: {
  value: ClientChoice | null;
  onChange: (client: ClientChoice | null) => void;
  optional?: boolean;
}) {
  const canSearch = useCan('leads:read');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(id);
  }, [search]);
  const results = useQuery({
    queryKey: ['accounts', 'client-search', q],
    queryFn: () =>
      api.get<LeadListDto>(`/leads?q=${encodeURIComponent(q)}&pageSize=8&sort=-lastActivityAt`),
    enabled: canSearch && q.length >= 2,
  });

  if (value?.kind === 'lead') {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-hud/30 bg-hud/5 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-neutral-950">{value.name}</p>
          <p className="truncate text-xs text-neutral-500">
            {[value.businessName, value.phone].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="grid size-8 place-items-center rounded-lg text-neutral-500 hover:bg-black/5"
          aria-label="Pick another client"
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }

  if (value?.kind === 'new' || !canSearch) {
    const typed = value ?? emptyNew;
    return (
      <div className="space-y-3 rounded-xl border border-black/10 p-3.5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-neutral-800">
            {canSearch ? 'Not in the CRM' : 'Client'}
          </p>
          {canSearch && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="text-xs text-hud hover:underline"
            >
              Search leads instead
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            aria-label="Client name"
            placeholder="Name"
            value={typed.name}
            onChange={(e) => onChange({ ...typed, name: e.target.value })}
          />
          <Input
            aria-label="Phone"
            placeholder="Phone"
            value={typed.phone}
            onChange={(e) => onChange({ ...typed, phone: e.target.value })}
          />
          <Input
            aria-label="Business"
            placeholder="Business (optional)"
            value={typed.businessName}
            onChange={(e) => onChange({ ...typed, businessName: e.target.value })}
          />
        </div>
        <p className="text-xs text-neutral-500">
          If the phone number belongs to a lead, it&apos;s linked to them.
        </p>
      </div>
    );
  }

  const items = results.data?.items ?? [];
  return (
    <div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-neutral-400"
          aria-hidden
        />
        <Input
          aria-label="Search clients"
          placeholder="Search leads by name, business or phone…"
          className="pl-10"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />
      </div>
      {q.length >= 2 && (
        <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-black/10">
          {items.map((lead) => (
            <li key={lead.id}>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    kind: 'lead',
                    id: lead.id,
                    name: lead.name,
                    phone: lead.phone,
                    businessName: lead.businessName,
                  })
                }
                className="flex w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-neutral-50"
              >
                <UserRound className="size-4 shrink-0 text-neutral-400" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{lead.name}</span>
                  <span className="block truncate text-xs text-neutral-500">
                    {[lead.businessName, lead.phone].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!results.isPending && !items.length && (
            <li className="px-3.5 py-2.5 text-sm text-neutral-500">No lead matches.</li>
          )}
        </ul>
      )}
      <button
        type="button"
        onClick={() => onChange({ ...emptyNew, name: /\d/.test(search) ? '' : search })}
        className="mt-2 text-xs text-hud hover:underline"
      >
        Client not in the CRM? Type their name and number
      </button>
      {optional && <span className="ml-2 text-xs text-neutral-400">(optional)</span>}
    </div>
  );
}

function clientInput(client: ClientChoice | null) {
  if (!client) return {};
  if (client.kind === 'lead') return { leadId: client.id };
  return {
    client: {
      name: client.name.trim(),
      phone: client.phone.trim(),
      businessName: client.businessName.trim(),
    },
  };
}

function PurposeSelect({
  value,
  onChange,
  id,
}: {
  value: PaymentPurpose | '';
  onChange: (purpose: PaymentPurpose) => void;
  id?: string;
}) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value as PaymentPurpose)}>
      <option value="" disabled>
        Pick one…
      </option>
      {paymentPurposes.map((p) => (
        <option key={p} value={p}>
          {paymentPurposeLabels[p]}
        </option>
      ))}
    </Select>
  );
}

function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
      {errorMessage(error)}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Sharing a link                                                      */
/* ------------------------------------------------------------------ */

function whatsappUrl(payment: PaymentDto) {
  const digits = payment.client.phone.replace(/\D/g, '');
  const to = /^01\d{9}$/.test(digits) ? `88${digits}` : digits;
  const amount = payment.amount ? ` of ${formatMoney(payment.amount)}` : '';
  const text = `Hi ${payment.client.name || 'there'}, here is your Muvance payment link for ${
    paymentPurposeLabels[payment.purpose]
  }${amount}: ${payment.url}`;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

function ShareLink({ payment }: { payment: PaymentDto }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(payment.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-xl border border-hud/30 bg-hud/5 px-3.5 py-2.5">
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900">
          {payment.url}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void copy()}>
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        {payment.client.phone && (
          <a
            href={whatsappUrl(payment)}
            target="_blank"
            rel="noreferrer"
            className={buttonStyles({ variant: 'secondary', size: 'sm' })}
          >
            <MessageCircle className="size-3.5" />
            Send on WhatsApp
          </a>
        )}
        <a
          href={payment.url}
          target="_blank"
          rel="noreferrer"
          className={buttonStyles({ variant: 'secondary', size: 'sm' })}
        >
          <ExternalLink className="size-3.5" />
          Open
        </a>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* New payment link                                                    */
/* ------------------------------------------------------------------ */

/** Filled in to start with, e.g. Growth Starter's ৳8,000 from Under 4 lac. */
type LinkDefaults = { purpose?: PaymentPurpose; amount?: number; detail?: string };

export function NewLinkModal({
  open,
  onClose,
  initialClient,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  initialClient?: ClientChoice | null;
  defaults?: LinkDefaults;
}) {
  const [made, setMade] = useState<PaymentDto | null>(null);
  const close = () => {
    setMade(null);
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title={made ? 'Payment link ready' : 'New payment link'}
      description={
        made
          ? 'Send it to the client. They see what it’s for and the amount, pay, and get a receipt once you confirm.'
          : 'The client opens it, pays with Bangla QR or bank transfer, and you confirm here.'
      }
      className="sm:max-w-xl"
    >
      {open &&
        (made ? (
          <div className="space-y-5">
            <ShareLink payment={made} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMade(null)}>
                Make another
              </Button>
              <Button onClick={close}>Done</Button>
            </div>
          </div>
        ) : (
          <NewLinkForm
            initialClient={initialClient ?? null}
            defaults={defaults}
            onMade={setMade}
            onCancel={close}
          />
        ))}
    </Modal>
  );
}

function NewLinkForm({
  initialClient,
  defaults,
  onMade,
  onCancel,
}: {
  initialClient: ClientChoice | null;
  defaults?: LinkDefaults;
  onMade: (payment: PaymentDto) => void;
  onCancel: () => void;
}) {
  const create = useCreateLink();
  const [client, setClient] = useState<ClientChoice | null>(initialClient);
  const [purpose, setPurpose] = useState<PaymentPurpose | ''>(defaults?.purpose ?? '');
  const [detail, setDetail] = useState(defaults?.detail ?? '');
  const [amount, setAmount] = useState(defaults?.amount ? String(defaults.amount) : '');
  const [note, setNote] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!purpose) return;
    create.mutate(
      {
        ...clientInput(client),
        purpose,
        detail,
        amount: amount ? Number(amount) : null,
        note,
      },
      { onSuccess: onMade },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <p className="mb-1.5 text-sm font-medium text-neutral-800">Client</p>
        <ClientPicker value={client} onChange={setClient} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="For">
          {(p) => <PurposeSelect {...p} value={purpose} onChange={setPurpose} />}
        </Field>
        <Field label="Amount (৳)" hint="Leave empty to let the client type it.">
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
            />
          )}
        </Field>
      </div>
      <Field
        label={purpose === 'other' ? 'What is it for?' : 'Details'}
        hint={
          purpose === 'other'
            ? 'Required. The client sees it.'
            : 'Optional, the client sees it. E.g. "December 2026".'
        }
      >
        {(p) => (
          <Input
            {...p}
            required={purpose === 'other'}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
          />
        )}
      </Field>
      <Field label="Team note" hint="Only the team sees this.">
        {(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <FormError error={create.error} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!purpose || !client} loading={create.isPending}>
          Make link
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* A transaction by hand                                               */
/* ------------------------------------------------------------------ */

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Noon on that day, your time: safely inside the day whatever the time zone. */
const dayToIso = (key: string) => new Date(`${key}T12:00:00`).toISOString();

export function AddTransactionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a transaction"
      description="Money that came in another way (cash, a direct transfer), or money spent."
      className="sm:max-w-xl"
    >
      {open && <AddTransactionForm onClose={onClose} />}
    </Modal>
  );
}

function AddTransactionForm({ onClose }: { onClose: () => void }) {
  const create = useCreateTransaction();
  const [direction, setDirection] = useState<PaymentDirection>('in');
  const [client, setClient] = useState<ClientChoice | null>(null);
  const [purpose, setPurpose] = useState<PaymentPurpose | ''>('');
  const [detail, setDetail] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<TxnMethod>('cash');
  const [trxId, setTrxId] = useState('');
  const [day, setDay] = useState(todayKey);
  const [note, setNote] = useState('');
  const out = direction === 'out';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      {
        direction,
        ...(out ? {} : clientInput(client)),
        purpose: out ? 'other' : purpose || 'other',
        detail,
        amount: Number(amount),
        method,
        trxId,
        date: dayToIso(day),
        note,
      },
      {
        onSuccess: (p) => {
          toast.success(`${p.ref} added`);
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div role="group" aria-label="Money in or out" className="grid grid-cols-2 gap-2">
        {(['in', 'out'] as const).map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={direction === d}
            onClick={() => setDirection(d)}
            className={cn(
              'rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors',
              direction === d
                ? 'border-neutral-950 bg-neutral-950 text-white'
                : 'border-black/10 hover:border-black/25',
            )}
          >
            {d === 'in' ? 'Money in' : 'Money out'}
          </button>
        ))}
      </div>
      {!out && (
        <div>
          <p className="mb-1.5 text-sm font-medium text-neutral-800">
            Client <span className="font-normal text-neutral-400">(optional)</span>
          </p>
          <ClientPicker value={client} onChange={setClient} />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {!out && (
          <Field label="For">
            {(p) => <PurposeSelect {...p} value={purpose} onChange={setPurpose} />}
          </Field>
        )}
        <Field label="Amount (৳)">
          {(p) => (
            <Input
              {...p}
              required
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
            />
          )}
        </Field>
        <Field label="Date">
          {(p) => (
            <Input
              {...p}
              type="date"
              required
              max={todayKey()}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          )}
        </Field>
        <Field label="Paid with">
          {(p) => (
            <Select {...p} value={method} onChange={(e) => setMethod(e.target.value as TxnMethod)}>
              {txnMethods.map((m) => (
                <option key={m} value={m}>
                  {txnMethodLabels[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Transaction ID" hint="Optional">
          {(p) => <Input {...p} value={trxId} onChange={(e) => setTrxId(e.target.value)} />}
        </Field>
      </div>
      <Field
        label={out ? 'What for?' : purpose === 'other' ? 'What is it for?' : 'Details'}
        hint={out ? 'E.g. "Office rent, December".' : 'Optional unless "Others".'}
      >
        {(p) => (
          <Input
            {...p}
            required={out || purpose === 'other'}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
          />
        )}
      </Field>
      <Field label="Team note" hint="Optional">
        {(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <FormError error={create.error} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!amount || (!out && !purpose)} loading={create.isPending}>
          Add
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* One payment                                                         */
/* ------------------------------------------------------------------ */

export function PaymentDetailModal({
  payment,
  onClose,
}: {
  payment: PaymentDto | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={!!payment}
      onClose={onClose}
      title={
        payment
          ? `${payment.ref} · ${payment.amount != null ? formatMoney(payment.amount) : 'Amount open'}`
          : ''
      }
      description={
        payment
          ? `${payment.direction === 'out' ? 'Money out' : paymentSourceLabels[payment.source]} · made ${formatDateTime(payment.createdAt)}${payment.createdBy ? ` by ${payment.createdBy}` : ''}`
          : undefined
      }
      className="sm:max-w-2xl"
    >
      {payment && <PaymentDetail key={payment.id} payment={payment} onClose={onClose} />}
    </Modal>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="min-w-0 break-words text-neutral-900">{children}</dd>
    </div>
  );
}

function PaymentDetail({ payment, onClose }: { payment: PaymentDto; onClose: () => void }) {
  const canWrite = useCan('accounts:write');
  const canDeletePaid = useCan('settings:manage');
  const update = useUpdatePayment();
  const remove = useDeletePayment();
  const duplicates = useDuplicates(payment);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [client, setClient] = useState<ClientChoice | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState(payment.note);
  const isIn = payment.direction === 'in';
  const needsAmount = payment.amount == null;

  const act = (input: Parameters<typeof update.mutate>[0], message: string) =>
    update.mutate(input, {
      onSuccess: () => {
        toast.success(message);
        onClose();
      },
    });

  return (
    <div className="space-y-5">
      <dl className="divide-y divide-black/[0.05]">
        <Row label="Status">
          <PaymentStatusBadge payment={payment} />
          {payment.status === 'paid' && payment.paidAt && (
            <span className="ml-2 text-xs text-neutral-500">
              {formatDateTime(payment.paidAt)}
              {payment.confirmedBy && ` · ${payment.confirmedBy}`}
            </span>
          )}
          {payment.status === 'rejected' && payment.rejectReason && (
            <span className="ml-2 text-xs text-neutral-500">{payment.rejectReason}</span>
          )}
        </Row>
        {isIn && (
          <Row label="Client">
            {payment.client.name || <span className="text-neutral-400">No client</span>}
            {payment.client.businessName && (
              <span className="text-neutral-500"> · {payment.client.businessName}</span>
            )}
            {payment.client.phone && (
              <span className="text-neutral-500 tabular-nums"> · {payment.client.phone}</span>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {payment.client.leadId ? (
                <Link
                  to={`/leads/${payment.client.leadId}`}
                  className="text-xs text-hud hover:underline"
                >
                  Open lead
                </Link>
              ) : (
                <Badge className="bg-amber-50 text-amber-700">Not linked to a lead</Badge>
              )}
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setAssigning((a) => !a)}
                  className="text-xs text-hud hover:underline"
                >
                  {payment.client.leadId ? 'Change' : 'Link to a lead'}
                </button>
              )}
            </div>
            {assigning && (
              <div className="mt-2 space-y-2">
                <ClientPicker value={client} onChange={setClient} />
                {client?.kind === 'lead' && (
                  <Button
                    size="sm"
                    loading={update.isPending}
                    onClick={() =>
                      act({ id: payment.id, leadId: client.id }, `Linked to ${client.name}`)
                    }
                  >
                    Link to {client.name}
                  </Button>
                )}
              </div>
            )}
          </Row>
        )}
        <Row label={isIn ? 'For' : 'What for'}>
          {isIn && paymentPurposeLabels[payment.purpose]}
          {payment.detail && (
            <span className={isIn ? 'text-neutral-500' : ''}>
              {isIn ? ' · ' : ''}
              {payment.detail}
            </span>
          )}
        </Row>
        {payment.method && <Row label="Paid with">{txnMethodLabels[payment.method]}</Row>}
        {payment.trxId && (
          <Row label="Transaction ID">
            <span className="font-mono">{payment.trxId}</span>
            {!!duplicates.data?.length && (
              <p className="mt-1 flex items-center gap-1.5 text-xs text-red-600">
                <TriangleAlert className="size-3.5" aria-hidden />
                Also used on {duplicates.data.map((d) => d.ref).join(', ')}. Check before
                confirming.
              </p>
            )}
          </Row>
        )}
        {payment.submittedAt && (
          <Row label="Client paid">{formatDateTime(payment.submittedAt)}</Row>
        )}
        {payment.clientNote && <Row label="Client’s note">{payment.clientNote}</Row>}
      </dl>

      {isIn && payment.status !== 'paid' && payment.status !== 'cancelled' && (
        <div>
          <p className="mb-2 text-sm font-medium text-neutral-800">Client’s link</p>
          <ShareLink payment={payment} />
        </div>
      )}
      {isIn && payment.status === 'paid' && (
        <a
          href={`${payment.url}/receipt`}
          target="_blank"
          rel="noreferrer"
          className={buttonStyles({ variant: 'secondary', size: 'sm' })}
        >
          <ExternalLink className="size-3.5" />
          Money receipt
        </a>
      )}

      {canWrite && (
        <Field label="Team note" hint="Only the team sees this.">
          {(p) => (
            <div className="flex gap-2">
              <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} />
              {note !== payment.note && (
                <Button
                  variant="secondary"
                  loading={update.isPending}
                  onClick={() => act({ id: payment.id, note }, 'Note saved')}
                >
                  Save
                </Button>
              )}
            </div>
          )}
        </Field>
      )}

      {canWrite && payment.status === 'submitted' && (
        <div className="rounded-xl bg-hud/5 p-4">
          <p className="text-sm text-neutral-800">
            Check your bank app or statement for{' '}
            <strong>{payment.amount != null ? formatMoney(payment.amount) : 'the payment'}</strong>
            {payment.trxId && (
              <>
                {' '}
                with transaction ID <strong className="font-mono">{payment.trxId}</strong>
              </>
            )}
            . The client gets their money receipt as soon as you confirm.
          </p>
          {rejecting ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="Why"
                placeholder="Why? The client sees this (optional)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button
                variant="danger"
                loading={update.isPending}
                onClick={() =>
                  act(
                    { id: payment.id, action: 'reject', rejectReason: reason },
                    'Marked as not received. The client can try again.',
                  )
                }
              >
                Not received
              </Button>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                loading={update.isPending}
                onClick={() => act({ id: payment.id, action: 'confirm' }, 'Confirmed: paid')}
              >
                <Check className="size-4" />
                Money received
              </Button>
              <Button variant="secondary" onClick={() => setRejecting(true)}>
                Not in the bank
              </Button>
            </div>
          )}
        </div>
      )}

      {canWrite && payment.status === 'requested' && (
        <div className="rounded-xl border border-black/10 p-4">
          <p className="text-sm text-neutral-700">
            Paid another way (cash, a transfer they didn’t enter)? Mark it as paid.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {needsAmount && (
              <Input
                aria-label="Amount received"
                placeholder="Amount received (৳)"
                className="w-48"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
              />
            )}
            <Button
              disabled={needsAmount && !amount}
              loading={update.isPending}
              onClick={() =>
                act(
                  {
                    id: payment.id,
                    action: 'confirm',
                    ...(needsAmount && { amount: Number(amount) }),
                  },
                  'Marked as paid',
                )
              }
            >
              <Check className="size-4" />
              Mark as paid
            </Button>
            <Button
              variant="ghost"
              loading={update.isPending}
              onClick={() =>
                confirm('Cancel this link? The client won’t be able to pay with it.') &&
                act({ id: payment.id, action: 'cancel' }, 'Link cancelled')
              }
            >
              Cancel link
            </Button>
          </div>
        </div>
      )}

      {canWrite && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-4">
          <div>
            {isIn &&
              (payment.status === 'rejected' ||
                payment.status === 'cancelled' ||
                payment.status === 'paid') && (
                <Button
                  variant="ghost"
                  size="sm"
                  loading={update.isPending}
                  onClick={() =>
                    confirm(
                      payment.status === 'paid'
                        ? 'Undo “paid”? The client’s receipt goes back to waiting for confirmation.'
                        : 'Reopen this payment?',
                    ) && act({ id: payment.id, action: 'reopen' }, 'Reopened')
                  }
                >
                  {payment.status === 'paid' ? 'Undo paid' : 'Reopen'}
                </Button>
              )}
          </div>
          {(payment.status !== 'paid' || canDeletePaid) && (
            <Button
              variant="danger-ghost"
              size="sm"
              loading={remove.isPending}
              onClick={() =>
                confirm(`Delete ${payment.ref}? This can’t be undone.`) &&
                remove.mutate(payment.id, {
                  onSuccess: () => {
                    toast.success(`${payment.ref} deleted`);
                    onClose();
                  },
                })
              }
            >
              <Trash2 className="size-3.5" />
              Delete
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Where clients pay                                                   */
/* ------------------------------------------------------------------ */

export function PaymentMethodsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = usePaymentSettings();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Payment methods"
      description="What clients see on pay.muvance.com and their payment links."
      className="sm:max-w-xl"
    >
      {open && settings.data && <PaymentMethodsForm initial={settings.data} onClose={onClose} />}
    </Modal>
  );
}

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that picture'));
    reader.readAsDataURL(file);
  });
}

function PaymentMethodsForm({
  initial,
  onClose,
}: {
  initial: PaymentSettingsDto;
  onClose: () => void;
}) {
  const save = useSavePaymentSettings();
  const canEdit = useCan('settings:manage');
  const [qr, setQr] = useState({ ...initial.qr, image: '' });
  const [bank, setBank] = useState(initial.bank);
  const [bkash, setBkash] = useState(initial.bkash);
  const [nagad, setNagad] = useState(initial.nagad);
  const preview = qr.image || initial.qr.imageUrl;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        qr: {
          enabled: qr.enabled,
          image: qr.image,
          accountName: qr.accountName,
          bankName: qr.bankName,
        },
        bank,
        bkash,
        nagad,
      },
      {
        onSuccess: () => {
          toast.success('Payment methods saved');
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset disabled={!canEdit} className="space-y-5">
        <section className="space-y-3 rounded-xl border border-black/10 p-4">
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-neutral-900">Bangla QR</span>
            <input
              type="checkbox"
              className="size-4 accent-neutral-950"
              checked={qr.enabled}
              onChange={(e) => setQr({ ...qr, enabled: e.target.checked })}
            />
          </label>
          <div className="flex items-start gap-4">
            <img
              src={preview}
              alt="Bangla QR"
              className="size-28 shrink-0 rounded-lg border border-black/10 bg-white object-contain p-1"
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  aria-label="Account name"
                  placeholder="Account name"
                  value={qr.accountName}
                  onChange={(e) => setQr({ ...qr, accountName: e.target.value })}
                />
                <Input
                  aria-label="Bank"
                  placeholder="Bank"
                  value={qr.bankName}
                  onChange={(e) => setQr({ ...qr, bankName: e.target.value })}
                />
              </div>
              <label
                className={cn(buttonStyles({ variant: 'secondary', size: 'sm' }), 'cursor-pointer')}
              >
                <Upload className="size-3.5" />
                Upload a new QR
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 600_000) {
                      toast.error('Use a picture under 600 KB.');
                      return;
                    }
                    setQr({ ...qr, image: await readImage(file) });
                  }}
                />
              </label>
              <p className="text-xs text-neutral-500">
                Crop it to just the QR code, so your address and phone number aren&apos;t on the
                page.
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-black/10 p-4">
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-neutral-900">Bank transfer (NPSB)</span>
            <input
              type="checkbox"
              className="size-4 accent-neutral-950"
              checked={bank.enabled}
              onChange={(e) => setBank({ ...bank, enabled: e.target.checked })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ['bankName', 'Bank'],
                ['accountName', 'Account name'],
                ['accountNo', 'Account number'],
                ['branch', 'Branch'],
                ['routingNo', 'Routing number'],
              ] as const
            ).map(([key, label]) => (
              <Input
                key={key}
                aria-label={label}
                placeholder={label}
                value={bank[key]}
                onChange={(e) => setBank({ ...bank, [key]: e.target.value })}
              />
            ))}
          </div>
        </section>
        <MfsSection label="bKash" value={bkash} onChange={setBkash} />
        <MfsSection label="Nagad" value={nagad} onChange={setNagad} />
      </fieldset>
      {!canEdit && (
        <p className="text-sm text-neutral-500">Only an owner or admin can change these.</p>
      )}
      <FormError error={save.error} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {canEdit ? 'Cancel' : 'Close'}
        </Button>
        {canEdit && (
          <Button type="submit" loading={save.isPending}>
            Save
          </Button>
        )}
      </div>
    </form>
  );
}

type MfsValue = PaymentSettingsDto['bkash'];

/** A bKash or Nagad number. Merchant: clients press "Payment"; personal: "Send Money". */
function MfsSection({
  label,
  value,
  onChange,
}: {
  label: string;
  value: MfsValue;
  onChange: (value: MfsValue) => void;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-black/10 p-4">
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-neutral-900">{label}</span>
        <input
          type="checkbox"
          className="size-4 accent-neutral-950"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          aria-label={`${label} number`}
          placeholder="01XXXXXXXXX"
          inputMode="tel"
          value={value.number}
          onChange={(e) => onChange({ ...value, number: e.target.value })}
        />
        <Select
          aria-label={`${label} account type`}
          value={value.type}
          onChange={(e) => onChange({ ...value, type: e.target.value as MfsValue['type'] })}
        >
          {mfsAccountTypes.map((t) => (
            <option key={t} value={t}>
              {t === 'merchant' ? 'Merchant (Payment)' : 'Personal (Send Money)'}
            </option>
          ))}
        </Select>
        <Input
          aria-label={`${label} account name`}
          placeholder="Name on the account"
          value={value.accountName}
          onChange={(e) => onChange({ ...value, accountName: e.target.value })}
        />
      </div>
    </section>
  );
}
