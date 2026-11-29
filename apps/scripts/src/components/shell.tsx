'use client';

import {
  CalendarCheck,
  ChevronsUpDown,
  LogOut,
  Menu as MenuIcon,
  Plus,
  Settings,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { switchWorkspaceAction } from '@/app/actions';
import { authClient } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import { Menu, MenuItem } from './ui';

type Ws = { id: string; name: string; role: string };

export function Shell({
  children,
  user,
  workspace,
  workspaces,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
  workspace: Ws;
  workspaces: Ws[];
}) {
  const path = usePathname();
  const router = useRouter();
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
      <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
        <img src="/icon.svg" alt="" className="h-8 w-8" />
        <div className="min-w-0">
          <div className="text-sm leading-tight font-semibold">Script Studio</div>
          <div className="text-[11px] text-slate-500">Muvance</div>
        </div>
      </div>
      <div className="px-3">
        <Menu
          align="left"
          trigger={
            <button className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:bg-slate-50">
              <span className="truncate font-medium">{workspace.name}</span>
              <ChevronsUpDown className="h-4 w-4 text-slate-400" />
            </button>
          }
        >
          {workspaces.map((w) => (
            <MenuItem
              key={w.id}
              onClick={async () => {
                await switchWorkspaceAction(w.id);
                router.push('/');
                router.refresh();
              }}
            >
              <span className={cn('truncate', w.id === workspace.id && 'font-semibold')}>
                {w.name}
              </span>
            </MenuItem>
          ))}
          <div className="my-1 border-t border-slate-100" />
          <MenuItem onClick={() => router.push('/onboarding?new=1')}>
            <Plus className="h-4 w-4" /> New workspace
          </MenuItem>
        </Menu>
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
                ? 'bg-brand-50 text-brand-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            <n.icon className="h-4 w-4" />
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="border-t border-slate-200 p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{user.name}</div>
            <div className="truncate text-xs text-slate-500">
              {user.email} · {workspace.role}
            </div>
          </div>
          <button
            title="Sign out"
            className="rounded-md p-2 text-slate-500 hover:bg-slate-100"
            onClick={async () => {
              await authClient.signOut();
              router.replace('/sign-in');
              router.refresh();
            }}
          >
            <LogOut className="h-4 w-4" />
          </button>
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
        <span className="text-sm font-semibold">Script Studio</span>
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
