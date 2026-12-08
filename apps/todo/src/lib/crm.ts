import { useEffect, useState } from 'react';
import type { TodoCrmDto } from '@muvance/shared';

/**
 * A BDE's CRM work for today, read-only (it's done in the Admin CRM). The last copy is kept, so
 * it still shows offline, marked with when it was fetched.
 */

const KEY = 'muvance-todo-crm';

function cached(): TodoCrmDto | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as TodoCrmDto | null;
  } catch {
    return null;
  }
}

export function useCrm(enabled: boolean) {
  const [data, setData] = useState<TodoCrmDto | null>(cached);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch('/api/todo/crm', { credentials: 'include' });
        if (!res.ok) throw new Error();
        const next = (await res.json()) as TodoCrmDto;
        localStorage.setItem(KEY, JSON.stringify(next));
        if (alive) {
          setData(next);
          setStale(false);
        }
      } catch {
        if (alive) setStale(true);
      }
    };
    void load();
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000);
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
    };
  }, [enabled]);

  return { data, stale };
}
