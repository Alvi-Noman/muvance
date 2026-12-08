import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  Check,
  CircleCheck,
  LoaderCircle,
} from 'lucide-react';
import {
  checkoutPaymentMethods,
  guidelineCheckoutSchema,
  guidelinePaySchema,
  type Availability,
  type CheckoutPaymentMethod,
  type GuidelineCheckoutDto,
} from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import {
  dayKeyToDate,
  detectedTimeZone,
  formatSlotTime,
  getAvailability,
  groupSlotsByDay,
} from '@/features/booking';
import { TextField, type FieldErrors } from '@/features/company';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { markRecording, recordingIds } from '@/lib/session-recorder';
import { isPaymentMethodReady, paymentDetails } from './payment-details';

type Step = 'details' | 'pay' | 'time' | 'done';

/** Kept for the browser tab, so a refresh doesn't lose their place. */
type Saved = { token: string; price: number; step: Step; name: string; startsAt?: string };
const STORAGE_KEY = 'muvance-guideline-checkout';

function loadSaved(): Saved | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

const taka = (n: number) => `৳${n.toLocaleString('en-US')}`;

const failureMessage = (error: unknown) =>
  error instanceof ApiClientError && error.status < 500
    ? error.message
    : "We couldn't send that. Check your connection and try again.";

/** Collects zod issues into one message per field. */
function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: FieldErrors = {};
  for (const issue of issues) errors[String(issue.path[0])] ??= issue.message;
  return errors;
}

const steps: { id: Exclude<Step, 'done'>; label: string }[] = [
  { id: 'details', label: 'Your details' },
  { id: 'pay', label: 'Payment' },
  { id: 'time', label: 'Intake meeting' },
];

/**
 * The Growth Guideline checkout: their details (which already lets the team call them back if
 * they leave), the payment by bKash, Nagad or bank, then a time for the intake meeting.
 */
export function GuidelineCheckout({ price }: { price: number }) {
  const [saved, setSaved] = useState<Saved | null>(loadSaved);
  const step: Step = saved?.step ?? 'details';

  const save = (next: Saved | null) => {
    setSaved(next);
    if (next) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(STORAGE_KEY);
  };

  return (
    <div className="rounded-[2rem] border border-black/5 bg-white/80 p-5 shadow-xl shadow-black/5 backdrop-blur sm:p-8">
      {step !== 'done' && (
        <ol className="mb-8 grid grid-cols-3 gap-2" aria-label="Checkout steps">
          {steps.map((s, i) => {
            const current = steps.findIndex((x) => x.id === step);
            return (
              <li
                key={s.id}
                aria-current={i === current ? 'step' : undefined}
                className="flex flex-col gap-2"
              >
                <span
                  className={cn(
                    'h-1 rounded-full transition-colors',
                    i <= current ? 'bg-neutral-950' : 'bg-black/10',
                  )}
                />
                <span
                  className={cn(
                    'text-xs font-medium sm:text-sm',
                    i === current ? 'text-neutral-950' : 'text-neutral-400',
                  )}
                >
                  {i < current && <Check className="mr-1 inline size-3.5" aria-hidden />}
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {step === 'details' && (
        <DetailsStep
          price={price}
          onDone={(checkout, name) => save({ ...checkout, step: 'pay', name })}
        />
      )}
      {step === 'pay' && saved && (
        <PayStep
          token={saved.token}
          price={saved.price}
          onBack={() => save(null)}
          onDone={() => save({ ...saved, step: 'time' })}
        />
      )}
      {step === 'time' && saved && (
        <TimeStep
          token={saved.token}
          onDone={(startsAt) => save({ ...saved, step: 'done', startsAt })}
        />
      )}
      {step === 'done' && saved && <DoneStep saved={saved} onReset={() => save(null)} />}
    </div>
  );
}

function StepHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h3 className="font-serif text-3xl sm:text-4xl">{title}</h3>
      {children && <p className="mt-2 text-sm text-neutral-600">{children}</p>}
    </div>
  );
}

function Failure({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
      {message}
    </p>
  );
}

function SubmitButton({ sending, children }: { sending: boolean; children: ReactNode }) {
  return (
    <Button type="submit" size="lg" disabled={sending} className="w-full sm:w-auto">
      {sending ? (
        <>
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Sending…
        </>
      ) : (
        <>
          {children}
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-1"
            aria-hidden
          />
        </>
      )}
    </Button>
  );
}

/* ------------------------------------------------------------------ */
/* Step 1: details                                                     */
/* ------------------------------------------------------------------ */

function DetailsStep({
  price,
  onDone,
}: {
  price: number;
  onDone: (checkout: GuidelineCheckoutDto, name: string) => void;
}) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const result = guidelineCheckoutSchema.safeParse(data);
    if (!result.success) {
      setErrors(fieldErrors(result.error.issues));
      return;
    }
    setErrors({});
    setSending(true);
    setFailure(undefined);
    try {
      const checkout = await apiClient.post<GuidelineCheckoutDto>('/guideline/checkout', {
        ...result.data,
        ...(await recordingIds()),
      });
      markRecording('guideline_checkout');
      onDone(checkout, result.data.name);
    } catch (error) {
      setFailure(failureMessage(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
      <StepHeading title="Tell us about you">
        Then pay {taka(price)} and pick a time for your intake meeting.
      </StepHeading>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField name="name" label="Your name" autoComplete="name" error={errors.name} />
        <TextField
          name="phone"
          label="Phone number"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="01XXXXXXXXX"
          error={errors.phone}
        />
        <TextField
          name="businessName"
          label="Business name"
          autoComplete="organization"
          error={errors.businessName}
        />
        <TextField
          name="businessType"
          label="What do you sell?"
          placeholder="e.g. handmade jewellery"
          error={errors.businessType}
        />
      </div>
      <TextField
        name="website"
        label="Facebook page or website"
        optional
        placeholder="facebook.com/yourpage"
        error={errors.website}
      />
      <Failure message={failure} />
      <div className="flex flex-col items-start gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-neutral-500">We only use these details to contact you.</p>
        <SubmitButton sending={sending}>Continue to payment</SubmitButton>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: payment                                                     */
/* ------------------------------------------------------------------ */

function PayStep({
  token,
  price,
  onBack,
  onDone,
}: {
  token: string;
  price: number;
  onBack: () => void;
  onDone: () => void;
}) {
  const [method, setMethod] = useState<CheckoutPaymentMethod>('bkash');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const details = paymentDetails[method];
  const ready = isPaymentMethodReady(method);
  const bank = method === 'bank';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const result = guidelinePaySchema.safeParse({ ...data, token, method });
    if (!result.success) {
      setErrors(fieldErrors(result.error.issues));
      return;
    }
    setErrors({});
    setSending(true);
    setFailure(undefined);
    try {
      await apiClient.post('/guideline/pay', result.data);
      markRecording('guideline_paid', { method });
      onDone();
    } catch (error) {
      setFailure(failureMessage(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-5">
      <StepHeading title={`Pay ${taka(price)}`}>
        Send the payment, then tell us the transaction ID so we can match it to you.
      </StepHeading>

      <div role="radiogroup" aria-label="Pay with" className="flex flex-wrap gap-2">
        {checkoutPaymentMethods.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={method === m}
            onClick={() => setMethod(m)}
            className={cn(
              'rounded-full border px-5 py-2.5 text-sm font-medium transition',
              method === m
                ? 'border-neutral-950 bg-neutral-950 text-white'
                : 'border-black/10 bg-white/80 text-neutral-700 hover:border-black/25',
            )}
          >
            {paymentDetails[m].label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-canvas p-5">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-neutral-500">Amount</dt>
            <dd className="font-semibold text-neutral-950">{taka(price)}</dd>
          </div>
          {details.rows.map((row) => (
            <div key={row.label} className="flex justify-between gap-4">
              <dt className="text-neutral-500">{row.label}</dt>
              <dd
                className={cn(
                  'text-right font-medium select-all',
                  row.value ? 'text-neutral-950' : 'text-neutral-400 italic',
                )}
              >
                {row.value ?? 'Coming soon'}
              </dd>
            </div>
          ))}
        </dl>
        <ol className="mt-4 list-decimal space-y-1 border-t border-black/5 pt-4 pl-5 text-sm text-neutral-600">
          {details.how.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </div>

      {!ready && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The {details.label} details are coming soon.
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          key={`${method}-sender`}
          name="senderNumber"
          label={bank ? 'Your account number' : `Your ${details.label} number`}
          inputMode={bank ? 'text' : 'tel'}
          error={errors.senderNumber}
        />
        <TextField
          key={`${method}-reference`}
          name="reference"
          label={bank ? 'Transfer reference' : 'Transaction ID (TrxID)'}
          autoCapitalize="characters"
          error={errors.reference}
        />
      </div>

      <Failure message={failure} />
      <div className="flex flex-col-reverse items-start gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-950"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Change my details
        </button>
        <SubmitButton sending={sending}>I&apos;ve paid</SubmitButton>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3: intake meeting time                                         */
/* ------------------------------------------------------------------ */

const formatDayLabel = (key: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dayKeyToDate(key));

function TimeStep({ token, onDone }: { token: string; onDone: (startsAt: string) => void }) {
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();

  const fetchTimes = () =>
    getAvailability()
      .then((a) => {
        setAvailability(a);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  useEffect(() => {
    void fetchTimes();
  }, []);

  const days = useMemo(
    () => (availability ? groupSlotsByDay(availability.slots, detectedTimeZone) : new Map()),
    [availability],
  );
  const dayKeys = [...days.keys()] as string[];
  const selectedDay = day ?? dayKeys[0] ?? null;
  const times: string[] = (selectedDay && days.get(selectedDay)) || [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!slot) return;
    setSending(true);
    setFailure(undefined);
    try {
      await apiClient.post('/guideline/meeting', {
        token,
        startsAt: slot,
        timeZone: detectedTimeZone,
      });
      markRecording('guideline_meeting');
      onDone(slot);
    } catch (error) {
      setFailure(failureMessage(error));
      if (error instanceof ApiClientError && error.status === 409) {
        setSlot(null);
        void fetchTimes();
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5">
      <StepHeading title="Pick a time to talk">
        Thanks, we&apos;ll check your payment. In the intake meeting you tell us about your
        business, so we can build your guideline. Times are in your time zone.
      </StepHeading>

      {loadFailed ? (
        <Failure message="We couldn't load the free times. Refresh the page to try again." />
      ) : !availability ? (
        <div className="grid h-40 place-items-center">
          <LoaderCircle className="size-5 animate-spin text-neutral-400" aria-hidden />
        </div>
      ) : dayKeys.length === 0 ? (
        <p className="rounded-2xl bg-canvas px-4 py-3 text-sm text-neutral-600">
          There are no free times right now. We&apos;ll call you to set one up.
        </p>
      ) : (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Day">
            {dayKeys.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={selectedDay === key}
                onClick={() => {
                  setDay(key);
                  setSlot(null);
                }}
                className={cn(
                  'shrink-0 rounded-2xl border px-4 py-2.5 text-sm font-medium whitespace-nowrap transition',
                  selectedDay === key
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-black/10 bg-white/80 text-neutral-700 hover:border-black/25',
                )}
              >
                {formatDayLabel(key)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Time">
            {times.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={slot === t}
                onClick={() => setSlot(t)}
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-sm font-medium tabular-nums transition',
                  slot === t
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-black/10 bg-white/80 text-neutral-700 hover:border-black/25',
                )}
              >
                {formatSlotTime(t, detectedTimeZone, true)}
              </button>
            ))}
          </div>
        </>
      )}

      <Failure message={failure} />
      {dayKeys.length > 0 && (
        <div className="flex justify-end pt-1">
          {slot ? (
            <SubmitButton sending={sending}>Book this time</SubmitButton>
          ) : (
            <Button type="button" size="lg" disabled className="w-full sm:w-auto">
              Pick a time
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Done                                                                */
/* ------------------------------------------------------------------ */

function DoneStep({ saved, onReset }: { saved: Saved; onReset: () => void }) {
  const when = saved.startsAt
    ? new Intl.DateTimeFormat('en-US', {
        timeZone: detectedTimeZone,
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(saved.startsAt))
    : null;

  return (
    <div className="flex flex-col items-center px-2 py-10 text-center" role="status">
      <span className="grid size-14 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
        <CircleCheck className="size-7" aria-hidden />
      </span>
      <h3 className="mt-6 font-serif text-4xl">You&apos;re all set, {saved.name.split(' ')[0]}</h3>
      {when && (
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-canvas px-4 py-2 text-sm font-medium">
          <CalendarCheck className="size-4" aria-hidden />
          Intake meeting: {when}
        </p>
      )}
      <p className="mt-4 max-w-md text-neutral-600">
        We&apos;ll check your payment and call you before the meeting. After it, we take a few days
        to build your guideline, then present it to you.
      </p>
      <button
        type="button"
        onClick={onReset}
        className="mt-8 text-sm text-neutral-500 underline-offset-4 hover:text-neutral-950 hover:underline"
      >
        Start a new checkout
      </button>
    </div>
  );
}
