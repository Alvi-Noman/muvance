import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  isPhone,
  paymentPurposeLabels,
  paymentPurposes,
  type PayConfigDto,
  type PaymentPurpose,
} from '@muvance/shared';
import { PayStep, type PayStepValues } from '@/components/PayStep';
import { api, errorMessage } from '@/lib/api';
import {
  Alert,
  Button,
  Card,
  Label,
  SelectInput,
  Shell,
  Spinner,
  TextInput,
  formatTaka,
} from '@/ui';

type Details = {
  phone: string;
  name: string;
  businessName: string;
  purpose: PaymentPurpose | '';
  detail: string;
  amount: string;
};

const empty: Details = {
  phone: '',
  name: '',
  businessName: '',
  purpose: '',
  detail: '',
  amount: '',
};

/** pay.muvance.com: anyone can pay. Who they are comes from their phone number. */
export function PayPage() {
  const navigate = useNavigate();
  const config = useQuery({
    queryKey: ['config'],
    queryFn: () => api.get<PayConfigDto>('/pay/config'),
  });
  const [step, setStep] = useState<'details' | 'pay'>('details');
  const [details, setDetails] = useState<Details>(empty);
  const [errors, setErrors] = useState<Partial<Record<keyof Details, string>>>({});
  const pay = useMutation({
    mutationFn: (values: PayStepValues) =>
      api.post<{ token: string }>('/pay', {
        ...details,
        amount: Number(details.amount),
        ...values,
      }),
    onSuccess: ({ token }) => void navigate(`/p/${token}`, { replace: true }),
  });

  const set = (key: keyof Details) => (value: string) => {
    setDetails((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const next = (e: FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (!isPhone(details.phone)) found.phone = 'Enter your phone number, e.g. 01712-345678';
    if (details.name.trim().length < 2) found.name = 'Enter your name';
    if (!details.purpose) found.purpose = 'Pick what you are paying for';
    if (details.purpose === 'other' && !details.detail.trim())
      found.detail = 'Write what it is for';
    if (!(Number(details.amount) > 0)) found.amount = 'Enter the amount';
    setErrors(found);
    if (Object.keys(found).length) return;
    setStep('pay');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (config.isPending) {
    return (
      <Shell>
        <div className="flex justify-center py-20">
          <Spinner className="size-6 text-muted" />
        </div>
      </Shell>
    );
  }
  if (config.error) {
    return (
      <Shell>
        <Alert>{errorMessage(config.error)}</Alert>
      </Shell>
    );
  }

  const amount = Number(details.amount);
  return (
    <Shell>
      <Card>
        {step === 'details' ? (
          <form onSubmit={next} noValidate className="space-y-5">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Pay Muvance</h1>
              <p className="mt-1.5 text-sm text-muted">
                Got a payment link from us? Use that instead: it has everything filled in.
              </p>
            </div>
            <Label
              label="Your phone number"
              hint={errors.phone ? undefined : 'The number you gave Muvance, so we know it’s you.'}
              error={errors.phone}
            >
              <TextInput
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="01712-345678"
                aria-invalid={!!errors.phone}
                value={details.phone}
                onChange={(e) => set('phone')(e.target.value)}
              />
            </Label>
            <Label label="Your name" error={errors.name}>
              <TextInput
                autoComplete="name"
                aria-invalid={!!errors.name}
                value={details.name}
                onChange={(e) => set('name')(e.target.value)}
              />
            </Label>
            <Label label="Business name" optional>
              <TextInput
                autoComplete="organization"
                value={details.businessName}
                onChange={(e) => set('businessName')(e.target.value)}
              />
            </Label>
            <Label label="What are you paying for?" error={errors.purpose}>
              <SelectInput
                aria-invalid={!!errors.purpose}
                value={details.purpose}
                onChange={(e) => set('purpose')(e.target.value)}
              >
                <option value="" disabled>
                  Choose…
                </option>
                {paymentPurposes.map((p) => (
                  <option key={p} value={p}>
                    {paymentPurposeLabels[p]}
                  </option>
                ))}
              </SelectInput>
            </Label>
            {details.purpose && (
              <Label
                label={details.purpose === 'other' ? 'What is it for?' : 'Details'}
                optional={details.purpose !== 'other'}
                hint={details.purpose === 'other' ? undefined : 'E.g. which month.'}
                error={errors.detail}
              >
                <TextInput
                  maxLength={200}
                  aria-invalid={!!errors.detail}
                  value={details.detail}
                  onChange={(e) => set('detail')(e.target.value)}
                />
              </Label>
            )}
            <Label label="Amount (৳)" error={errors.amount}>
              <TextInput
                inputMode="decimal"
                placeholder="0"
                aria-invalid={!!errors.amount}
                value={details.amount}
                onChange={(e) => set('amount')(e.target.value.replace(/[^\d.]/g, ''))}
              />
            </Label>
            <Button type="submit" className="w-full">
              Continue
            </Button>
          </form>
        ) : (
          <div className="space-y-6">
            <div>
              <button
                type="button"
                onClick={() => setStep('details')}
                className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
              >
                <ArrowLeft className="size-4" aria-hidden />
                Change details
              </button>
              <p className="text-sm text-muted">
                {details.purpose && paymentPurposeLabels[details.purpose]}
                {details.detail && ` · ${details.detail}`}
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                {formatTaka(amount)}
              </h1>
              <p className="mt-1 text-sm text-muted">
                {details.name}
                {details.businessName && ` · ${details.businessName}`}
              </p>
            </div>
            <PayStep
              methods={config.data.methods}
              amount={amount}
              submitting={pay.isPending}
              error={pay.error ? errorMessage(pay.error) : null}
              onSubmit={(values) => pay.mutate(values)}
            />
          </div>
        )}
      </Card>
    </Shell>
  );
}
