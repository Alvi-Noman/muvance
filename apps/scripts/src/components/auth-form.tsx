'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { Button, Input, Label } from './ui';

export function AuthForm({
  mode,
  next,
  email: presetEmail,
}: {
  mode: 'sign-in' | 'sign-up';
  next?: string;
  email?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState(presetEmail ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res =
      mode === 'sign-up'
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password });
    setBusy(false);
    if (res.error) {
      setError(res.error.message ?? 'That didn’t work. Check your details.');
      return;
    }
    router.replace(mode === 'sign-up' && target === '/' ? '/onboarding' : target);
    router.refresh();
  }

  const q = next
    ? `?next=${encodeURIComponent(next)}${presetEmail ? `&email=${encodeURIComponent(presetEmail)}` : ''}`
    : '';
  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === 'sign-up' ? (
        <div>
          <Label htmlFor="name">Your name</Label>
          <Input
            id="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
        </div>
      ) : null}
      <div>
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />
      </div>
      <div>
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
        />
        {mode === 'sign-up' ? (
          <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>
        ) : null}
      </div>
      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
      <Button type="submit" className="w-full" size="lg" loading={busy}>
        {mode === 'sign-up' ? 'Create account' : 'Sign in'}
      </Button>
      <p className="text-center text-sm text-slate-600">
        {mode === 'sign-up' ? (
          <>
            Have an account?{' '}
            <Link className="font-medium text-brand-600" href={`/sign-in${q}`}>
              Sign in
            </Link>
          </>
        ) : (
          <>
            New here?{' '}
            <Link className="font-medium text-brand-600" href={`/sign-up${q}`}>
              Create an account
            </Link>
          </>
        )}
      </p>
    </form>
  );
}

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <img src="/icon.svg" alt="" className="h-9 w-9" />
          <div>
            <div className="text-sm font-semibold">Muvance Script Studio</div>
            <div className="text-xs text-slate-500">Hooks, bases and video scripts</div>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </main>
  );
}
