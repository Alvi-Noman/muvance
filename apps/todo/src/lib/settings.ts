import { useSyncExternalStore } from 'react';

/** How alerts sound on this device. Kept on the device (each phone can sound different). */

export const ringtones = ['classic', 'marimba', 'digital', 'bells'] as const;
export type Ringtone = (typeof ringtones)[number];
export const ringtoneLabels: Record<Ringtone, string> = {
  classic: 'Classic phone',
  marimba: 'Marimba',
  digital: 'Digital alarm',
  bells: 'Bells',
};

export interface Settings {
  ringtone: Ringtone;
  /** How long a ringing task rings, in seconds. 0: until you stop it. */
  ringSeconds: 30 | 60 | 120 | 0;
  /** Urgent tasks ring too, without turning it on for each. */
  ringUrgent: boolean;
  /** Ring on every task with a time. */
  ringAll: boolean;
  /** The short chime for tasks that don't ring. */
  chime: boolean;
  /** 0.2 – 1. */
  volume: number;
}

const KEY = 'muvance-todo-settings';
const defaults: Settings = {
  ringtone: 'classic',
  ringSeconds: 60,
  ringUrgent: false,
  ringAll: false,
  chime: true,
  volume: 0.8,
};

function read(): Settings {
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return defaults;
  }
}

let settings = read();
const listeners = new Set<() => void>();

export const getSettings = () => settings;

export function updateSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((l) => l());
}

export function useSettings() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => settings,
  );
}

/** Whether this task rings (rather than chimes) when its time comes. */
export function ringsFor(item: { ring?: boolean; priority: number }) {
  const s = settings;
  return Boolean(item.ring) || s.ringAll || (s.ringUrgent && item.priority === 2);
}
