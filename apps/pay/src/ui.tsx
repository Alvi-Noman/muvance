import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from './lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 552 270"
      className={cn('h-auto shrink-0', className)}
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="8"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M72 105H184L120 262H8Z" />
      <path d="M232 105H344L280 262H168Z" />
      <path d="M433 8H544L440 262H329Z" />
    </svg>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent',
        className,
      )}
      aria-hidden
    />
  );
}

/** The page frame: logo on top, a card in the middle, a quiet footer. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:py-12">
      <Link to="/" className="mb-6 flex items-center gap-2">
        <span className="inline-flex size-9 items-center justify-center rounded-xl bg-ink text-white">
          <LogoMark className="w-5" />
        </span>
        <span className="font-logo text-lg font-semibold tracking-[-0.03em]">Muvance</span>
        <span className="ml-1 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-muted ring-1 ring-line">
          Pay
        </span>
      </Link>
      <main className="animate-fade-up w-full max-w-[480px]">{children}</main>
      <footer className="mt-8 text-center text-xs text-muted">
        Muvance Digital · House 22, Road 2A, Nikunja 2, Khilkhet, Dhaka
        <br />
        Questions? WhatsApp or call your Muvance contact.
      </footer>
    </div>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-3xl bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.06),0_12px_40px_-12px_rgba(0,0,0,0.12)] ring-1 ring-line sm:p-8',
        className,
      )}
    >
      {children}
    </div>
  );
}

const control =
  'w-full rounded-xl border border-line bg-white px-3.5 text-[15px] outline-none transition placeholder:text-neutral-400 focus:border-ink focus:ring-4 focus:ring-black/5 aria-[invalid=true]:border-red-500';

export function Label({
  label,
  hint,
  error,
  optional,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </span>
      <span className="mt-1.5 block">{children}</span>
      {(error || hint) && (
        <span className={cn('mt-1.5 block text-xs', error ? 'text-red-600' : 'text-muted')}>
          {error ?? hint}
        </span>
      )}
    </label>
  );
}

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(control, 'h-12', className)} />;
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(control, 'py-3', className)} />;
}

export function SelectInput({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select {...props} className={cn(control, 'h-12 appearance-none pr-10', className)}>
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted"
        aria-hidden
      />
    </span>
  );
}

export function Button({
  loading,
  variant = 'primary',
  className,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={cn(
        'inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-[15px] font-medium transition disabled:opacity-50',
        variant === 'primary'
          ? 'bg-ink text-white hover:bg-black'
          : 'bg-white text-ink ring-1 ring-line hover:bg-neutral-50',
        className,
      )}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Alert({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'info';
  children: ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : undefined}
      className={cn(
        'rounded-xl px-3.5 py-2.5 text-sm',
        tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-accent-soft text-accent',
      )}
    >
      {children}
    </p>
  );
}

/** "৳15,000" with Bangladeshi grouping (lakh/crore). */
const taka = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const formatTaka = (n: number) => `৳${taka.format(n)}`;

const dateTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
