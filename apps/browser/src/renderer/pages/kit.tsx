import clsx from 'clsx';
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import logo from '../common/logo.svg';

const NAV = [
  ['history', 'History'],
  ['bookmarks', 'Bookmarks'],
  ['downloads', 'Downloads'],
  ['extensions', 'Extensions'],
  ['settings', 'Settings'],
] as const;

/** Frame shared by the built-in pages, as in the Admin CRM: brand, mono breadcrumb, Orbitron title. */
export function PageShell({
  title,
  italic,
  actions,
  children,
}: {
  title: string;
  italic?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const current = location.hostname;
  const here = NAV.find(([host]) => host === current)?.[1] ?? title;
  return (
    <div className="aurora min-h-screen">
      <header className="sticky top-0 z-10 border-b border-line bg-[rgb(4_11_19/0.82)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-5 px-6">
          <a href="muvance://newtab/" className="flex items-center gap-3" aria-label="New tab">
            <img
              src={logo}
              alt=""
              className="size-8 rounded-md drop-shadow-[0_0_10px_rgb(92_225_255/0.55)]"
            />
            <span>
              <span className="block font-display text-[13px] font-semibold tracking-[0.18em] uppercase">
                Muvance
              </span>
              <span className="hud-label block text-[9.5px] text-hud">Browser</span>
            </span>
          </a>
          <nav className="ml-auto flex gap-1" aria-label="Browser pages">
            {NAV.map(([host, label]) => (
              <a
                key={host}
                href={`muvance://${host}/`}
                aria-current={current === host ? 'page' : undefined}
                className={clsx(
                  'rounded-md px-3 py-2 text-[13px] font-medium tracking-wide transition-all',
                  current === host
                    ? 'bg-[rgb(92_225_255/0.1)] text-hud shadow-[inset_0_-2px_0_var(--hud),0_0_18px_-6px_rgb(92_225_255/0.6)]'
                    : 'text-muted hover:bg-hover hover:text-fg',
                )}
              >
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 pt-8 pb-24">
        <p className="hud-label mb-6 text-[10.5px] text-muted">
          Muvance <span className="text-hud">/</span> {here}
        </p>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="hud-title text-[34px] leading-none">
              {title} {italic && <span className="text-gradient">{italic}</span>}
            </h1>
            <div className="hud-rule mt-3 w-40" />
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx('hud-panel rounded-2xl p-6', className)}>{children}</section>;
}

export function Button({
  variant = 'secondary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  return (
    <button
      type="button"
      {...props}
      className={clsx(
        'inline-flex h-9 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-medium whitespace-nowrap transition-all disabled:opacity-50',
        variant === 'primary' && 'hud-button font-semibold',
        variant === 'secondary' &&
          'border border-[rgb(92_225_255/0.3)] bg-[rgb(92_225_255/0.04)] text-fg hover:border-[rgb(92_225_255/0.7)] hover:bg-[rgb(92_225_255/0.1)] hover:text-hud',
        variant === 'ghost' && 'text-muted hover:bg-hover hover:text-fg',
        variant === 'danger' && 'text-danger hover:bg-hover',
        className,
      )}
    />
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors',
        checked ? 'bg-hud shadow-[0_0_12px_-2px_var(--hud)]' : 'bg-press',
      )}
    >
      <span
        className={clsx(
          'absolute top-0.5 size-5 rounded-full bg-surface shadow transition-all',
          checked ? 'left-[22px]' : 'left-0.5',
        )}
      />
    </button>
  );
}

export function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line py-4 last:border-0 last:pb-0 first:pt-0">
      <div className="min-w-0">
        <div className="text-[14px] font-medium">{title}</div>
        {hint && <div className="mt-0.5 text-[13px] text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-16 text-center text-muted">
      {children}
    </div>
  );
}

export function Favicon({ url, className }: { url: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  let src: string | null = null;
  try {
    const u = new URL(url);
    if (u.protocol.startsWith('http')) src = `${u.origin}/favicon.ico`;
  } catch {
    src = null;
  }
  if (!src || failed) {
    let letter = '?';
    try {
      letter = new URL(url).hostname.replace(/^www\./, '')[0]?.toUpperCase() ?? '?';
    } catch {
      // keep '?'
    }
    return (
      <span
        aria-hidden
        className={clsx(
          'grid size-4 shrink-0 place-items-center rounded bg-line text-[9px] font-semibold',
          className,
        )}
      >
        {letter}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      className={clsx('size-4 shrink-0', className)}
      onError={() => setFailed(true)}
    />
  );
}
