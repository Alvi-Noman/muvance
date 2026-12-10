import type { MuvanceApp } from './crm';

/* ------------------------------------------------------------------ */
/* Muvance tools on Muvance Browser's home page                        */
/* ------------------------------------------------------------------ */

export const launcherIcons = ['crm', 'mail', 'chat', 'meet', 'account', 'website', 'app'] as const;
export type LauncherIcon = (typeof launcherIcons)[number];

export interface MuvanceTool {
  id: string;
  name: string;
  description: string;
  icon: LauncherIcon;
  /** Shown only to accounts with access to this app (null: everyone). */
  access: MuvanceApp | null;
}

/**
 * Every Muvance tool, in the order the home page shows them. To add a new app: add it here and
 * give it an address in the API (modules/auth/launcher.ts). Every browser shows it after its
 * next check (at sign-in and every 30 minutes), with no browser update.
 */
export const muvanceTools: MuvanceTool[] = [
  {
    id: 'admin',
    name: 'Admin',
    description: 'Leads, pipeline, meetings',
    icon: 'crm',
    access: 'admin',
  },
  {
    id: 'mail',
    name: 'Mail',
    description: 'Your @muvance.com inbox',
    icon: 'mail',
    access: 'mail',
  },
  { id: 'chat', name: 'Chat', description: 'Team and clients', icon: 'chat', access: 'chat' },
  { id: 'meet', name: 'Meet', description: 'Video meetings', icon: 'meet', access: 'meet' },
  {
    id: 'todo',
    name: 'To-do',
    description: 'Client tasks and reminders',
    icon: 'app',
    access: null,
  },
  {
    id: 'academy',
    name: 'Academy',
    description: 'Courses and training',
    icon: 'app',
    access: null,
  },
  {
    id: 'accounts',
    name: 'Account',
    description: 'Your Muvance account',
    icon: 'account',
    access: null,
  },
  { id: 'website', name: 'Website', description: 'muvance.com', icon: 'website', access: null },
];

/** The Muvance extension for Chrome. Its ID comes from the key in apps/extension's manifest. */
export const muvanceExtensionId = 'efigbghoojbhpppclbhkcljgfigfbhig';

/** A Muvance tool as the browser gets it: with its address. */
export interface LauncherAppDto {
  id: string;
  name: string;
  description: string;
  icon: LauncherIcon;
  url: string;
}
