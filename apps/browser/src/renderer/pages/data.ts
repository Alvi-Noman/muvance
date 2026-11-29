import { useCallback, useEffect, useState } from 'react';
import { page, usePageEvent } from '../common/api';

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

/** Loads data through the page API and reloads it when the given change event fires. */
export function usePageData<T>(method: string, event: string | null, ...args: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const key = JSON.stringify(args);
  const load = useCallback(() => {
    page
      .call<T>(method, ...(JSON.parse(key) as unknown[]))
      .then(setData)
      .catch(console.error);
  }, [method, key]);
  useEffect(load, [load]);
  usePageEvent(event ?? '__none__', load);
  return [data, load, setData] as const;
}
