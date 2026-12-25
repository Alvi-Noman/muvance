import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { motion } from 'motion/react';
import {
  bookingDetailsSchema,
  NOT_ELIGIBLE_MESSAGE,
  SALES_MINIMUM_NOTICE,
  type BookingDetails,
  type OfferChoice,
} from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { markRecording } from '@/lib/session-recorder';
import { gaveLowSales, getDraft, markAttempted, markOffer, markRejected } from '../lib/draft';
import { GrowthOffer } from './GrowthOffer';

type FieldErrors = Partial<Record<keyof BookingDetails, string>>;

type FieldConfig = {
  name: Exclude<keyof BookingDetails, 'message'>;
  label: string;
  placeholder: string;
  type?: 'text' | 'tel';
  inputMode?: 'text' | 'tel' | 'url';
  /** Fixed text shown inside the end of the field, e.g. a currency. */
  suffix?: string;
  /** Span both columns on wider screens. */
  wide?: boolean;
  autoComplete: string;
};

// Required fields, in display order. "Anything we should know?" is rendered separately below.
const fields: FieldConfig[] = [
  { name: 'name', label: 'Name', placeholder: 'Your full name', autoComplete: 'name' },
  {
    name: 'phone',
    label: 'Phone number',
    placeholder: '+880 1XXX-XXXXXX',
    type: 'tel',
    inputMode: 'tel',
    autoComplete: 'tel',
  },
  {
    name: 'businessName',
    label: 'Business name',
    placeholder: 'Your brand',
    autoComplete: 'organization',
  },
  {
    name: 'website',
    label: 'Website',
    placeholder: 'yourbrand.com',
    inputMode: 'url',
    autoComplete: 'url',
  },
  {
    name: 'monthlySales',
    label: 'Average monthly sales',
    placeholder: 'e.g. 50 lac or 50,00,000',
    suffix: 'Taka',
    autoComplete: 'off',
    wide: true,
  },
];

const inputStyles =
  'w-full rounded-xl border border-white/10 bg-white/[0.06] px-4 py-3 text-sm text-white outline-none transition placeholder:text-neutral-500 focus:border-white/40 focus:bg-white/10 focus:ring-4 focus:ring-white/5 aria-[invalid=true]:border-red-400/70 aria-[invalid=true]:bg-red-400/5';

const valuesOf = (form: HTMLFormElement): Record<string, string> =>
  Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value)]));

const scrollToCenter = (el: HTMLElement | null) =>
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });

type BookingDetailsFormProps = {
  onSubmit: (details: BookingDetails) => void;
  isPending: boolean;
  error: Error | null;
  /** Called when the chosen time was taken by someone else in the meantime. */
  onSlotTaken: () => void;
  /** Called with everything typed so far, on every change. */
  onChange?: (values: Record<string, string>) => void;
  /** Called when they leave a field, or with "all" when they press Book. */
  onFieldDone?: (values: Record<string, string>, field: string) => void;
  /** Called when they pressed Book but something has to be fixed first, or they can't book. */
  onNotBooked?: () => void;
  /** Called when they press a button on the Growth Starter offer (sales under the minimum). */
  onOfferChoice?: (choice: OfferChoice) => void;
};

export function BookingDetailsForm({
  onSubmit,
  isPending,
  error,
  onSlotTaken,
  onChange,
  onFieldDone,
  onNotBooked,
  onOfferChoice,
}: BookingDetailsFormProps) {
  const [errors, setErrors] = useState<FieldErrors>({});
  // Typed earlier in this tab, e.g. before going back to change the time.
  const [saved] = useState(() => getDraft().values);
  // Pressing Book with low sales shows an error. Raising the answer after that doesn't get
  // them in: the next Book turns them away.
  const [turnedAway, setTurnedAway] = useState(() => getDraft().rejected);
  // Sales under the minimum, everything else fine: the Growth Starter offer instead of booking.
  // Kept for the tab, so reloading shows it again.
  const [offer, setOffer] = useState(() => getDraft().offer ?? null);
  const notEligible = turnedAway || (error instanceof ApiClientError && error.status === 422);
  const slotTaken = error instanceof ApiClientError && error.status === 409;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    const typed = valuesOf(event.currentTarget);
    markAttempted();
    onFieldDone?.(typed, 'all');
    const values: Record<string, string | undefined> = { ...typed };
    // Only the optional message treats empty as "not provided"; required fields keep ''
    // so they fail with their own friendly message rather than a generic type error.
    if (values.message === '') values.message = undefined;

    const result = bookingDetailsSchema.safeParse(values);
    if (
      !result.success &&
      result.error.issues.every(
        (issue) => issue.path[0] === 'monthlySales' && issue.message === SALES_MINIMUM_NOTICE,
      )
    ) {
      setErrors({});
      markOffer('shown');
      markRecording('offer-shown');
      // Saves them, offer and all, for the team to call.
      onNotBooked?.();
      setOffer('shown');
      return;
    }
    if (!result.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof BookingDetails;
        fieldErrors[key] ??= issue.message;
      }
      setErrors(fieldErrors);
      onNotBooked?.();
      // Bring the first problem into view (useful on small screens).
      event.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }

    setErrors({});
    if (gaveLowSales()) {
      markRejected();
      markRecording('not-eligible');
      onNotBooked?.();
      setTurnedAway(true);
      return;
    }
    onSubmit(result.data);
  }

  if (offer && !notEligible) {
    return (
      <GrowthOffer
        state={offer}
        phone={getDraft().values.phone ?? ''}
        onChoose={(choice) => {
          markOffer(choice);
          setOffer(choice);
          onOfferChoice?.(choice);
        }}
      />
    );
  }

  if (notEligible) {
    return (
      <div
        role="alert"
        // Much shorter than the form it replaces, so it may be off screen: bring it into view.
        ref={scrollToCenter}
        className="flex min-h-72 flex-col items-center justify-center text-center"
      >
        <h2 className="text-xl font-semibold tracking-tight">We can&apos;t book this call</h2>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-neutral-400">
          {NOT_ELIGIBLE_MESSAGE}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      onChange={(event) => onChange?.(valuesOf(event.currentTarget))}
      onBlur={(event) => {
        const field = (event.target as HTMLElement).getAttribute('name');
        if (field) onFieldDone?.(valuesOf(event.currentTarget), field);
      }}
      noValidate
      className="space-y-5"
    >
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Your details</h2>
        <p className="mt-1 text-sm text-neutral-400">
          So we can prepare for the call and reach you on the day.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {fields.map((field, i) => (
          <motion.div
            key={field.name}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 + i * 0.04, duration: 0.3 }}
            className={field.wide ? 'sm:col-span-2' : undefined}
          >
            <Field label={field.label} name={field.name} error={errors[field.name]}>
              <div className="relative">
                <input
                  id={field.name}
                  name={field.name}
                  type={field.type}
                  inputMode={field.inputMode}
                  autoCapitalize={field.inputMode === 'url' ? 'none' : undefined}
                  spellCheck={field.inputMode === 'url' ? false : undefined}
                  autoComplete={field.autoComplete}
                  placeholder={field.placeholder}
                  defaultValue={saved[field.name]}
                  aria-invalid={!!errors[field.name]}
                  aria-describedby={
                    [
                      field.suffix && `${field.name}-suffix`,
                      errors[field.name] && `${field.name}-error`,
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  className={cn(inputStyles, field.suffix && 'pr-16')}
                />
                {field.suffix && (
                  <span
                    id={`${field.name}-suffix`}
                    className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-medium text-neutral-400"
                  >
                    {field.suffix}
                  </span>
                )}
              </div>
            </Field>
          </motion.div>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.3 }}
      >
        <Field label="Anything we should know?" name="message" optional error={errors.message}>
          <textarea
            id="message"
            name="message"
            rows={3}
            defaultValue={saved.message}
            placeholder="Your goals, current results, what's not working…"
            className={cn(inputStyles, 'resize-none')}
          />
        </Field>
      </motion.div>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200 sm:flex-row sm:items-center sm:justify-between"
        >
          {slotTaken ? error.message : 'Something went wrong. Please try again.'}
          {slotTaken && (
            <button
              type="button"
              onClick={onSlotTaken}
              className="shrink-0 font-medium text-white underline underline-offset-4"
            >
              Pick another time
            </button>
          )}
        </div>
      )}

      <Button type="submit" variant="inverted" size="lg" disabled={isPending} className="w-full">
        {isPending ? (
          <>
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Booking…
          </>
        ) : (
          <>
            Book a call
            <ArrowRight
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </>
        )}
      </Button>
      <p className="text-center text-xs text-neutral-500">
        We work only with businesses making 4 lac taka or more in monthly sales.
      </p>
    </form>
  );
}

type FieldProps = {
  label: string;
  name: string;
  optional?: boolean;
  error?: string;
  children: ReactNode;
};

function Field({ label, name, optional, error, children }: FieldProps) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 flex items-baseline justify-between text-sm font-medium text-neutral-200"
      >
        {label}
        {optional && <span className="text-xs font-normal text-neutral-500">Optional</span>}
      </label>
      {children}
      {error && (
        <p id={`${name}-error`} role="status" className="mt-1.5 text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
