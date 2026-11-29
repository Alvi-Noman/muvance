import clsx from 'clsx';
import { ArrowRight, Columns2, Command, KeyRound, Layers, Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AccountInfo } from '../../shared/types';
import { ui, useUiEvent } from '../common/api';
import logo from '../common/logo.svg';

type Result = { ok: true; me: AccountInfo } | { ok: false; message: string };

const field =
  'h-12 w-full rounded-xl border border-line bg-field px-4 text-[14.5px] outline-none transition placeholder:text-faint focus:border-transparent focus:bg-field-focus focus:shadow-[0_0_0_1px_var(--space),0_0_28px_-6px_var(--space)]';

/** Full-window sign-in shown before the browser opens. A Muvance account is required. */
export function SignIn() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState<AccountInfo | null>(null);
  const idRef = useRef<HTMLInputElement>(null);

  useUiEvent<[string | null]>('signin:reason', setReason);
  useEffect(() => idRef.current?.focus(), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('Enter your username or email and your password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await ui.invoke<Result>('account:sign-in', identifier, password);
      if (!result.ok) {
        setError(result.message);
        setPassword('');
      } else if (result.me.mustChangePassword) {
        setNeedsPassword(result.me);
      }
      // On success the main process closes this window and opens the browser.
    } catch {
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const continueAfterPassword = async () => {
    setBusy(true);
    setError(null);
    const result = await ui.invoke<{ ok: boolean; message?: string }>('account:continue');
    setBusy(false);
    if (!result.ok) {
      setError(result.message ?? 'Not yet.');
      if (result.message?.startsWith('Please sign in')) {
        setNeedsPassword(null);
        setPassword('');
      }
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 md:grid-cols-[1.05fr_1fr]">
      {/* Brand side */}
      <section className="drag relative hidden overflow-hidden md:flex md:flex-col md:justify-between md:p-10">
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(38rem 30rem at 0% 0%, color-mix(in srgb, var(--space) 38%, transparent), transparent 65%), radial-gradient(34rem 28rem at 100% 100%, color-mix(in srgb, var(--space-2) 26%, transparent), transparent 60%)',
          }}
        />
        <div
          aria-hidden
          className="absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_75%)]"
          style={{
            backgroundImage:
              'linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="relative flex items-center gap-3">
          <img
            src={logo}
            alt=""
            className="size-9 rounded-xl shadow-[0_0_28px_-4px_var(--space)]"
          />
          <span className="font-display text-[17px] font-semibold tracking-wide">
            Muvance Browser
          </span>
        </div>

        <div className="relative">
          <h1 className="font-display text-[46px] leading-[1.02] font-semibold tracking-tight">
            Your browser,
            <br />
            <span className="text-gradient">signed in to Muvance.</span>
          </h1>
          <ul className="mt-8 space-y-3 text-[14px] text-muted">
            {[
              [Layers, 'Spaces keep work and personal tabs apart'],
              [Columns2, 'Split view, Peek and focus mode built in'],
              [Command, 'Everything one Ctrl+K away'],
            ].map(([Icon, text]) => {
              const I = Icon as typeof Layers;
              return (
                <li key={text as string} className="flex items-center gap-3">
                  <span className="glass grid size-8 place-items-center rounded-lg">
                    <I className="size-4 text-[var(--space)]" />
                  </span>
                  {text as string}
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative flex items-center gap-2 text-[12px] text-faint">
          <ShieldCheck className="size-4" /> Your sign-in is stored encrypted by Windows on this PC.
        </p>
      </section>

      {/* Form side */}
      <section className="relative flex flex-col justify-center px-8 py-12 sm:px-14">
        <div className="drag absolute inset-x-0 top-0 h-10" />
        <div className="mx-auto w-full max-w-[380px]">
          <div className="mb-8 flex items-center gap-3 md:hidden">
            <img src={logo} alt="" className="size-8 rounded-lg" />
            <span className="font-display text-[16px] font-semibold">Muvance Browser</span>
          </div>

          {needsPassword ? (
            <div>
              <span className="glass mb-5 grid size-12 place-items-center rounded-2xl">
                <KeyRound className="size-6 text-[var(--space)]" />
              </span>
              <h2 className="font-display text-[28px] font-semibold tracking-tight">
                Set your own password
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">
                Hi {needsPassword.name.split(' ')[0] || 'there'}, your account is still on the
                starting password an admin gave you. Choose your own on your Muvance account page,
                then come back here.
              </p>
              <button
                type="button"
                className="mt-7 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--space)] to-[var(--space-2)] text-[14.5px] font-semibold text-white shadow-[0_10px_30px_-10px_var(--space)] hover:brightness-110"
                onClick={() => ui.send('account:open-site')}
              >
                Open my Muvance account
              </button>
              <button
                type="button"
                disabled={busy}
                className="glass mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-medium hover:bg-surface-2 disabled:opacity-60"
                onClick={continueAfterPassword}
              >
                {busy ? 'Checking…' : "I've set it, continue"}
              </button>
              {error && (
                <p role="alert" className="mt-4 text-[13px] text-danger">
                  {error}
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <span className="glass mb-5 grid size-12 place-items-center rounded-2xl">
                <Lock className="size-5 text-[var(--space)]" />
              </span>
              <h2 className="font-display text-[30px] font-semibold tracking-tight">Sign in</h2>
              <p className="mt-1.5 text-[14px] text-muted">
                Use your Muvance account to open the browser.
              </p>

              {reason && (
                <p className="mt-5 rounded-xl border border-[color-mix(in_srgb,var(--space)_35%,transparent)] bg-[color-mix(in_srgb,var(--space)_10%,transparent)] px-4 py-3 text-[13px]">
                  {reason}
                </p>
              )}

              <label className="mt-7 block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-muted">
                  Username or email
                </span>
                <input
                  ref={idRef}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  spellCheck={false}
                  placeholder="alvi or alvi@muvance.com"
                  className={field}
                />
              </label>
              <label className="mt-4 block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-muted">Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className={field}
                />
              </label>

              {error && (
                <p role="alert" className="mt-4 text-[13px] text-danger">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className={clsx(
                  'mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--space)] to-[var(--space-2)] text-[14.5px] font-semibold text-white shadow-[0_10px_30px_-10px_var(--space)] transition hover:brightness-110',
                  busy && 'opacity-70',
                )}
              >
                {busy ? 'Signing in…' : 'Sign in'}
                {!busy && <ArrowRight className="size-4" />}
              </button>

              <p className="mt-6 text-[12.5px] leading-relaxed text-faint">
                Don't have an account, or forgot your password? Muvance accounts are created by a
                Muvance admin. Ask them to add you or send you a new password link.
              </p>
            </form>
          )}
        </div>

        <button
          type="button"
          className="absolute right-6 bottom-5 text-[12px] text-faint hover:text-fg"
          onClick={() => ui.send('account:quit')}
        >
          Quit
        </button>
      </section>
    </div>
  );
}
