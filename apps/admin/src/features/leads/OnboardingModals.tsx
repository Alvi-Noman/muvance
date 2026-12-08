import { useState, type FormEvent } from 'react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import {
  GUIDELINE_PRICE,
  paymentMethodLabels,
  paymentMethods,
  type LeadDto,
  type PaymentMethod,
} from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useGuidelinePayment } from './leads-api';

/** Where early-stage businesses pay for the Growth Guideline. */
export const GUIDELINE_URL = 'https://muvance.com/guideline';

export function copyGuidelineLink() {
  void navigator.clipboard
    .writeText(GUIDELINE_URL)
    .then(() => toast.success('Guideline link copied. Send it to them on WhatsApp.'))
    .catch(() => toast.error(`Couldn't copy. The link is ${GUIDELINE_URL}`));
}

export function CopyGuidelineLinkButton({
  variant = 'secondary',
}: {
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  return (
    <Button variant={variant} onClick={copyGuidelineLink}>
      <Copy className="size-4" aria-hidden />
      Copy payment link
    </Button>
  );
}

/**
 * Disqualifying a new or low-revenue business frees its booked call slot right away. The lead
 * isn't lost: it waits in "Call back" until someone calls and sorts it into a track.
 */
export function DisqualifyModal({
  lead,
  open,
  onClose,
  onConfirm,
  loading,
}: {
  lead: Pick<LeadDto, 'name' | 'nextMeetingAt'> | null;
  open: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lead ? `Requalify ${lead.name}?` : 'Requalify?'}
      description={
        (lead?.nextMeetingAt
          ? 'Their booked call is cancelled, so the time opens up for someone else. '
          : '') +
        'They move to the To requalify list: call them, find out if they are an established or a new business, and take them from there.'
      }
    >
      {open && <DisqualifyForm {...{ onClose, onConfirm, loading }} />}
    </Modal>
  );
}

function DisqualifyForm({
  onClose,
  onConfirm,
  loading,
}: {
  onClose: () => void;
  onConfirm: (note: string) => void;
  loading?: boolean;
}) {
  const [note, setNote] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(note);
      }}
      className="space-y-5"
    >
      <Field label="Why" hint="Optional, e.g. “New business, no sales yet”.">
        {(p) => <Textarea {...p} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="danger" loading={loading}>
          Requalify
        </Button>
      </div>
    </form>
  );
}

/** Records a guideline payment that came in some other way (or confirms the one they sent). */
export function RecordPaymentModal({
  lead,
  open,
  onClose,
}: {
  lead: LeadDto;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record the guideline payment"
      description={`From ${lead.name}. Check the money arrived before saving.`}
    >
      {open && <RecordPaymentForm lead={lead} onClose={onClose} />}
    </Modal>
  );
}

function RecordPaymentForm({ lead, onClose }: { lead: LeadDto; onClose: () => void }) {
  const pay = useGuidelinePayment(lead.id);
  const [method, setMethod] = useState<PaymentMethod>(lead.guideline.method ?? 'bkash');
  const [reference, setReference] = useState(lead.guideline.reference);
  const [amount, setAmount] = useState(String(lead.guideline.amount || GUIDELINE_PRICE));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    pay.mutate(
      { status: 'paid', method, reference, amount: Math.round(Number(amount) || 0) },
      {
        onSuccess: () => {
          toast.success('Payment recorded');
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Paid by">
          {(p) => (
            <Select
              {...p}
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            >
              {paymentMethods.map((m) => (
                <option key={m} value={m}>
                  {paymentMethodLabels[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Amount (৳)">
          {(p) => (
            <Input
              {...p}
              type="number"
              min={0}
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label="Transaction ID or reference" hint="Optional.">
        {(p) => <Input {...p} value={reference} onChange={(e) => setReference(e.target.value)} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={pay.isPending}>
          Record payment
        </Button>
      </div>
    </form>
  );
}
