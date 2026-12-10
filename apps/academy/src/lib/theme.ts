import { useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';
const KEY = 'academy-theme';
const system = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

export function readTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

const isDark = () => {
  const theme = readTheme();
  return theme === 'dark' || (theme === 'system' && system.matches);
};

function apply() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', isDark() ? '#0f0f11' : '#f4f4f2');
  listeners.forEach((l) => l());
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  apply();
}

system.addEventListener('change', apply);
apply();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useTheme = () => useSyncExternalStore(subscribe, readTheme);
export const useIsDark = () => useSyncExternalStore(subscribe, isDark);
