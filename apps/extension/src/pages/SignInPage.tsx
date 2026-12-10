import { ArrowRight, KeyRound, Lock } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ACCOUNTS_URL } from '../lib/config';
import type { Result } from '../lib/types';
import { nextFromHash } from '../lib/url';
import { api, loadStatus, useLive } from './api';
import logo from './logo.svg';

const field =
  'h-12 w-full rounded-xl border border-line bg-field px-4 text-[14.5px] outline-none transition placeholder:text-faint focus:border-transparent focus:bg-field-focus focus:shadow-[0_0_0_1px_var(--hud),0_0_28px_-6px_var(--hud)]';
const primary =
  'hud-button flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14.5px] font-semibold disabled:opacity-60';

/** Shown instead of every page until a Muvance account is signed in. */
export function SignInPage() {
  const [status] = useLive(loadStatus);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Signed in, here or in another tab: go on to the page that was asked for.
  const unlocked = status?.unlocked ?? false;
  useEffect(() => {
    if (unlocked && !busy) {
      window.location.replace(
        nextFromHash(window.location.hash) ?? chrome.runtime.getURL('newtab.html'),
      );
    }
  }, [unlocked, busy]);

  const run = async (action: () => Promise<Result>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) {
        setError(result.message);
        setPassword('');
      }
    } catch {
      setError('Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('Enter your username or email and your password.');
      return;
    }
    void run(() => api.signIn(identifier, password));
  };

  if (!status || unlocked) return <div className="aurora min-h-screen" />;

  return (
    <main className="aurora grid min-h-screen place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex items-center justify-center gap-3">
          <img src={logo} alt="" className="size-10 rounded-xl shadow-[0_0_28px_-4px_var(--hud)]" />
          <span className="font-display text-[18px] font-semibold tracking-wide">Muvance</span>
        </div>

        <div className="hud-panel rounded-2xl p-8">
          {status.me?.mustChangePassword ? (
            <>
              <KeyRound className="size-7 text-hud" aria-hidden />
              <h1 className="hud-title mt-4 text-[24px]">Set your own password</h1>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">
                Hi {status.me.name.split(' ')[0] || 'there'}, your account is still on the starting
                password an admin gave you. Choose your own on your Muvance account page, then come
                back here.
              </p>
              <a href={ACCOUNTS_URL} target="_blank" rel="noreferrer" className={`${primary} mt-7`}>
                Open my Muvance account
              </a>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => api.continueSignIn())}
                className="mt-3 h-12 w-full rounded-xl border border-line text-[14px] font-medium hover:bg-hover disabled:opacity-60"
              >
                {busy ? 'Checking…' : "I've set it, continue"}
              </button>
            </>
          ) : (
            <form onSubmit={submit} noValidate>
              <Lock className="size-6 text-hud" aria-hidden />
              <h1 className="hud-title mt-4 text-[26px]">Sign in</h1>
              <p className="mt-1.5 text-[14px] text-muted">
                Use your Muvance account to start browsing.
              </p>
              {status.lockReason && (
                <p className="mt-5 rounded-xl border border-[rgb(92_225_255/0.35)] bg-[rgb(92_225_255/0.08)] px-4 py-3 text-[13px]">
                  {status.lockReason}
                </p>
              )}
              <label className="mt-6 block">
                <span className="mb-1.5 block text-[12.5px] font-medium text-muted">
                  Username or email
                </span>
                <input
                  autoFocus
                  id="identifier"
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
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className={field}
                />
              </label>
              <button type="submit" disabled={busy} className={`${primary} mt-6`}>
                {busy ? 'Signing in…' : 'Sign in'}
                {!busy && <ArrowRight className="size-4" aria-hidden />}
              </button>
              <p className="mt-6 text-[12.5px] leading-relaxed text-faint">
                No account, or forgot your password? Ask a Muvance admin to add you or send you a
                new password link.
              </p>
            </form>
          )}
          {error && (
            <p role="alert" className="mt-4 text-[13px] text-danger">
              {error}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
