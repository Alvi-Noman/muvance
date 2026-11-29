import { cn } from '@/lib/utils';

/** The Muvance mark (the same three bars as every Muvance app). */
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

/** Black tile with the mark, plus the "Muvance" wordmark. */
export function Logo({ product, className }: { product?: string; className?: string }) {
  return (
    <span className={cn('flex items-center gap-2', className)}>
      <span className="inline-flex size-8 items-center justify-center rounded-xl bg-ink text-white">
        <LogoMark className="w-[18px]" />
      </span>
      <span className="leading-tight">
        <span className="block font-logo text-[17px] font-semibold tracking-[-0.03em]">
          Muvance
        </span>
        {product ? <span className="block text-[11px] text-muted">{product}</span> : null}
      </span>
    </span>
  );
}
