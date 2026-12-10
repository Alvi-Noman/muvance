import type { LauncherAppDto } from '@muvance/shared';

export interface AccountInfo {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  /** Still on a starting password: they must set their own on the accounts site first. */
  mustChangePassword: boolean;
}

export interface Shortcut {
  id: string;
  name: string;
  url: string;
}

export interface LauncherState {
  apps: LauncherAppDto[];
  custom: Shortcut[];
}

export interface MonitorStatus {
  /** Within the person's monitored work hours, so breaks can be taken. */
  tracking: boolean;
  onBreak: boolean;
  breakUsedSeconds: number;
  breakMinutes: number;
}

export interface Status {
  me: AccountInfo | null;
  /** Signed in with their own password: browsing is allowed. */
  unlocked: boolean;
  lockReason: string | null;
  monitor: MonitorStatus;
}

export type Result = { ok: true } | { ok: false; message: string };

/** What the extension's pages can ask the background for. */
export interface Api {
  status: () => Promise<Status>;
  signIn: (identifier: string, password: string) => Promise<Result>;
  continueSignIn: () => Promise<Result>;
  signOut: () => Promise<void>;
  toggleBreak: () => Promise<MonitorStatus>;
  launcher: () => Promise<LauncherState>;
  addShortcut: (name: string, url: string) => Promise<Result>;
  removeShortcut: (id: string) => Promise<void>;
}
