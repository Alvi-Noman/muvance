import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { TodoColor } from '@muvance/shared';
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

/** Each client's colour: a dot, a soft background, and its text. Written out for Tailwind. */
export const colorStyles: Record<
  TodoColor,
  { dot: string; soft: string; text: string; bar: string }
> = {
  blue: {
    dot: 'bg-[#2f5bff]',
    soft: 'bg-[#eef2ff]',
    text: 'text-[#2443c4]',
    bar: 'from-[#2f5bff]',
  },
  violet: {
    dot: 'bg-violet-500',
    soft: 'bg-violet-50',
    text: 'text-violet-700',
    bar: 'from-violet-500',
  },
  pink: { dot: 'bg-pink-500', soft: 'bg-pink-50', text: 'text-pink-700', bar: 'from-pink-500' },
  red: { dot: 'bg-red-500', soft: 'bg-red-50', text: 'text-red-700', bar: 'from-red-500' },
  orange: {
    dot: 'bg-orange-500',
    soft: 'bg-orange-50',
    text: 'text-orange-700',
    bar: 'from-orange-500',
  },
  amber: {
    dot: 'bg-amber-400',
    soft: 'bg-amber-50',
    text: 'text-amber-700',
    bar: 'from-amber-400',
  },
  green: {
    dot: 'bg-emerald-500',
    soft: 'bg-emerald-50',
    text: 'text-emerald-700',
    bar: 'from-emerald-500',
  },
  teal: { dot: 'bg-teal-500', soft: 'bg-teal-50', text: 'text-teal-700', bar: 'from-teal-500' },
  slate: {
    dot: 'bg-stone-500',
    soft: 'bg-stone-100',
    text: 'text-stone-700',
    bar: 'from-stone-500',
  },
};

export function Avatar({
  name,
  url,
  className,
}: {
  name: string;
  url: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return url && !failed ? (
    <img
      src={url}
      alt=""
      onError={() => setFailed(true)}
      className={cn('size-8 shrink-0 rounded-full object-cover', className)}
    />
  ) : (
    <span
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white',
        className,
      )}
    >
      {initials}
    </span>
  );
}

/** A panel: from the right on a computer, from the bottom on a phone. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40">
      <div className="animate-fade-in absolute inset-0 bg-black/25" onClick={onClose} />
      <div
        role="dialog"
        aria-modal
        className="animate-sheet-up md:animate-sheet-left absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-3xl bg-white shadow-2xl md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[440px] md:rounded-none md:rounded-l-3xl"
      >
        <div className="flex items-center gap-2 px-5 pt-4 pb-2 md:pt-5">
          <div className="mx-auto h-1 w-10 rounded-full bg-line md:hidden" />
        </div>
        <div className="flex items-start gap-3 px-5 pb-3">
          <div className="min-w-0 flex-1">{title}</div>
          <button
            onClick={onClose}
            className="-mr-1 rounded-full p-1.5 text-muted transition hover:bg-canvas hover:text-ink"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 pb-6">{children}</div>
        {footer && (
          <div className="border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/** A small menu that opens under its button and closes on outside clicks. */
export function Menu({
  button,
  children,
  align = 'right',
  className,
}: {
  button: (open: boolean, toggle: () => void) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className={cn('relative', className)}>
      {button(open, () => setOpen((o) => !o))}
      {open && (
        <div
          className={cn(
            'animate-pop absolute top-full z-30 mt-1.5 min-w-[200px] rounded-2xl bg-white p-1.5 shadow-[0_10px_40px_-8px_rgba(0,0,0,0.22)] ring-1 ring-line',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  icon,
  children,
  onClick,
  danger,
  disabled,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition hover:bg-canvas disabled:opacity-40 disabled:hover:bg-transparent',
        danger && 'text-red-600 hover:bg-red-50',
      )}
    >
      {icon && <span className="text-muted [&>svg]:size-4">{icon}</span>}
      {children}
    </button>
  );
}

export function Button({
  variant = 'primary',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'soft' | 'danger';
}) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition disabled:opacity-50',
        variant === 'primary' && 'bg-ink text-white hover:bg-black',
        variant === 'soft' && 'bg-canvas text-ink hover:bg-line',
        variant === 'ghost' && 'text-muted hover:bg-canvas hover:text-ink',
        variant === 'danger' && 'text-red-600 hover:bg-red-50',
        className,
      )}
    />
  );
}
