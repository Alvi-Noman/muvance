'use client';

import {
  CalendarCheck,
  LayoutGrid,
  LogOut,
  Menu as MenuIcon,
  Settings,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Logo } from './logo';

export function Shell({
  children,
  user,
  role,
  accountsUrl,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
  role: string;
  accountsUrl: string;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const nav = [
    { href: '/', label: 'Today', icon: CalendarCheck, active: path === '/' },
    {
      href: '/clients',
      label: 'Clients',
      icon: Users,
      active: path.startsWith('/clients') || path.startsWith('/products'),
    },
    { href: '/settings', label: 'Settings', icon: Settings, active: path.startsWith('/settings') },
  ];

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-2">
        <Logo product="Script Studio" />
      </div>
      <nav className="mt-4 flex-1 space-y-0.5 px-3">
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setOpen(false)}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium',
              n.active
                ? 'bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-line'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            <n.icon className="h-4 w-4" />
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="px-3 pb-2">
        <a
          href={accountsUrl}
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <LayoutGrid className="h-4 w-4" />
          All Muvance apps
        </a>
      </div>
      <div className="border-t border-slate-200 p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{user.name}</div>
            <div className="truncate text-xs text-slate-500">
              {user.email} · {role === 'owner' ? 'Owner' : 'Strategist'}
            </div>
          </div>
          <form action="/api/sign-out" method="post">
            <button
              title="Sign out of Muvance"
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-60">
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-slate-200 bg-slate-50/80 lg:block">
        {sidebar}
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-50 shadow-xl">{sidebar}</aside>
        </div>
      ) : null}
      <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        <button
          onClick={() => setOpen((o) => !o)}
          className="-ml-1 rounded-md p-1.5 hover:bg-slate-100"
          aria-label="Menu"
        >
          {open ? <X className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
        </button>
        <Logo product="Script Studio" />
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  crumbs,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  crumbs?: { href: string; label: string }[];
}) {
  return (
    <div className="mb-6">
      {crumbs?.length ? (
        <div className="mb-1.5 flex flex-wrap items-center gap-1 text-xs text-slate-500">
          {crumbs.map((c, i) => (
            <span key={c.href} className="flex items-center gap-1">
              {i > 0 ? <span>/</span> : null}
              <Link href={c.href} className="hover:text-slate-800">
                {c.label}
              </Link>
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle ? <div className="mt-1 text-sm text-slate-600">{subtitle}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
