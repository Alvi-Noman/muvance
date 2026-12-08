import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createLeadSchema } from '@muvance/shared';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { api, errorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { useCreateLead } from './leads-api';
import { SlotPicker } from './SlotPicker';

const empty = { name: '', phone: '', businessName: '', website: '', monthlySales: '', message: '' };

/**
 * "Add lead" for people who didn't book on the website (calls, referrals, events).
 * They start at "Discovery booked"; pick their discovery call time here, or later.
 */
export function LeadFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const create = useCreateLead();
  const queryClient = useQueryClient();
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [callAt, setCallAt] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);

  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = createLeadSchema.safeParse(values);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    create.mutate(parsed.data, {
      onSuccess: async (lead) => {
        if (callAt) {
          setBooking(true);
          try {
            await api.post(`/leads/${lead.id}/meetings`, {
              type: 'discovery',
              startsAt: callAt,
              durationMinutes: 30,
            });
            void queryClient.invalidateQueries();
            toast.success(`Lead added. Discovery call ${formatDateTime(callAt)}.`);
          } catch (error) {
            toast.error(`Lead added, but the call wasn’t booked: ${errorMessage(error)}`);
          } finally {
            setBooking(false);
          }
        } else {
          toast.success('Lead added. Schedule their discovery call next.');
        }
        setValues(empty);
        setCallAt(null);
        onClose();
        navigate(`/leads/${lead.id}`);
      },
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a lead"
      description="For people who didn't book on the website. Pick their discovery call time now, or later."
      className="sm:max-w-2xl"
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" error={errors.name}>
            {(p) => <Input {...p} value={values.name} onChange={set('name')} />}
          </Field>
          <Field label="Phone" error={errors.phone}>
            {(p) => (
              <Input
                {...p}
                type="tel"
                placeholder="+880 1XXX-XXXXXX"
                value={values.phone}
                onChange={set('phone')}
              />
            )}
          </Field>
          <Field label="Business name">
            {(p) => <Input {...p} value={values.businessName} onChange={set('businessName')} />}
          </Field>
          <Field label="Website" error={errors.website}>
            {(p) => (
              <Input
                {...p}
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="yourbrand.com"
                value={values.website}
                onChange={set('website')}
              />
            )}
          </Field>
          <Field label="Average monthly sales">
            {(p) => (
              <div className="relative">
                <Input
                  {...p}
                  placeholder="e.g. 50 lac or 50,00,000"
                  aria-describedby="monthly-sales-suffix"
                  className="pr-14"
                  value={values.monthlySales}
                  onChange={set('monthlySales')}
                />
                <span
                  id="monthly-sales-suffix"
                  className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-neutral-500"
                >
                  Taka
                </span>
              </div>
            )}
          </Field>
        </div>
        <Field label="Notes">
          {(p) => <Textarea {...p} rows={3} value={values.message} onChange={set('message')} />}
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-neutral-800">
            Discovery call <span className="font-normal text-neutral-500">(optional)</span>
          </legend>
          <SlotPicker value={callAt} onChange={setCallAt} />
          {callAt && (
            <p className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-neutral-50 px-4 py-3 text-sm text-neutral-600">
              <span>
                Discovery call on{' '}
                <span className="font-medium text-neutral-900">{formatDateTime(callAt)}</span>
              </span>
              <button
                type="button"
                onClick={() => setCallAt(null)}
                className="text-xs font-medium text-neutral-500 hover:text-neutral-950"
              >
                Clear
              </button>
            </p>
          )}
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={create.isPending || booking}>
            {callAt ? 'Add lead and book call' : 'Add lead'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
