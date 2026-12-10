import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { muvanceExtensionId, type BrowserMonitoringConfig } from '@muvance/shared';
import { describe, expect, it } from 'vitest';
import { inWorkHours, reminderDue } from './schedule';
import { MAX_STRETCH_MS, advance, type Current, type Seen } from './segments';
import { cleanUrl, nextFromHash, typedUrl } from './url';

const SEC = 1000;
const MIN = 60 * SEC;
const mail: Seen = { state: 'active', url: 'https://mail.muvance.com/', title: 'Mail' };
const docs: Seen = { state: 'active', url: 'https://docs.google.com/', title: 'Docs' };
const at = (seen: Seen, start: number, end: number): Current => ({
  id: 'one',
  start,
  end,
  ...seen,
});

describe('advance', () => {
  it('extends the same page, whatever its title does', () => {
    const { closed, current } = advance(
      at(mail, 0, 30 * SEC),
      { ...mail, title: '(1) Mail' },
      60 * SEC,
    );
    expect(closed).toEqual([]);
    expect(current).toMatchObject({ id: 'one', start: 0, end: 60 * SEC, title: '(1) Mail' });
  });

  it('gives the time until a change to the page that was in front', () => {
    const { closed, current } = advance(at(mail, 0, 30 * SEC), docs, 50 * SEC);
    expect(closed).toMatchObject([{ start: 0, end: 50 * SEC, url: mail.url }]);
    expect(current).toMatchObject({ start: 50 * SEC, end: 50 * SEC, url: docs.url });
  });

  it('folds a moment on a page into the next one, leaving no gap', () => {
    const { closed, current } = advance(at(mail, 0, 0), docs, 1 * SEC);
    expect(closed).toEqual([]);
    expect(current).toMatchObject({ start: 0, end: 1 * SEC, url: docs.url });
  });

  it('splits long stretches, which the server would cut off at 30 minutes', () => {
    let current: Current | null = at(mail, 0, 0);
    const closed: Current[] = [];
    for (let t = 30 * SEC; t <= 120 * MIN; t += 30 * SEC) {
      const next = advance(current, mail, t);
      closed.push(...next.closed);
      current = next.current;
    }
    const all = [...closed, current!];
    expect(Math.max(...all.map((c) => c.end - c.start))).toBeLessThanOrEqual(MAX_STRETCH_MS);
    expect(all.reduce((sum, c) => sum + c.end - c.start, 0)).toBe(120 * MIN);
  });

  it('counts a sleeping PC as away, in stretches that join up', () => {
    const { closed, current } = advance(at(mail, 0, 5 * MIN), docs, 65 * MIN);
    expect(closed[0]).toMatchObject({ state: 'active', end: 5 * MIN });
    const away = closed.slice(1);
    expect(away.every((c) => c.state === 'away' && c.end - c.start <= MAX_STRETCH_MS)).toBe(true);
    expect(away.reduce((sum, c) => sum + c.end - c.start, 0)).toBe(60 * MIN);
    expect(current).toMatchObject({ start: 65 * MIN, url: docs.url });
  });

  it('stops when nothing should be recorded', () => {
    expect(advance(at(mail, 0, 30 * SEC), null, 40 * SEC)).toMatchObject({
      closed: [{ end: 40 * SEC }],
      current: null,
    });
    expect(advance(null, null, 0)).toEqual({ closed: [], current: null });
  });
});

describe('work hours', () => {
  const config: BrowserMonitoringConfig = {
    monitored: true,
    days: [0, 1, 2, 3, 4, 5, 6],
    start: '11:00',
    end: '19:00',
    utcOffsetMinutes: 360,
    idleMinutes: 5,
    breakMinutes: 60,
    breakUsedSeconds: 0,
    reminderEveryMinutes: 180,
    autoLockMinutes: 30,
  };
  const t = (iso: string) => Date.parse(iso);

  it('follows Bangladesh time', () => {
    expect(inWorkHours(config, t('2026-12-10T04:59:00Z'))).toBe(false);
    expect(inWorkHours(config, t('2026-12-10T05:00:00Z'))).toBe(true);
    expect(inWorkHours(config, t('2026-12-10T12:59:00Z'))).toBe(true);
    expect(inWorkHours(config, t('2026-12-10T13:00:00Z'))).toBe(false);
  });

  it('records nobody who is not monitored', () => {
    expect(inWorkHours({ ...config, monitored: false }, t('2026-12-10T06:00:00Z'))).toBe(false);
    expect(inWorkHours({ ...config, days: [1] }, t('2026-12-10T06:00:00Z'))).toBe(false);
    expect(inWorkHours(null, t('2026-12-10T06:00:00Z'))).toBe(false);
  });

  it('reminds at the start of the day, then every few hours', () => {
    const now = t('2026-12-10T06:00:00Z');
    expect(reminderDue(config, t('2026-12-09T12:00:00Z'), now)).toBe(true);
    expect(reminderDue(config, t('2026-12-10T05:00:00Z'), now)).toBe(false);
    expect(reminderDue(config, t('2026-12-10T03:00:00Z'), now)).toBe(true);
  });
});

describe('addresses', () => {
  it('tells addresses from searches', () => {
    expect(typedUrl('muvance.com')).toBe('https://muvance.com/');
    expect(typedUrl('localhost:5174/x')).toBe('http://localhost:5174/x');
    expect(typedUrl('https://a.b/c?d=1')).toBe('https://a.b/c?d=1');
    expect(typedUrl('best ad agency')).toBeNull();
    expect(typedUrl('javascript:alert(1)')).toBeNull();
  });

  it('only continues to web pages after signing in', () => {
    expect(nextFromHash('#next=https://a.com/x?y=1#z')).toBe('https://a.com/x?y=1#z');
    expect(nextFromHash('#next=javascript:alert(1)')).toBeNull();
    expect(nextFromHash('')).toBeNull();
  });

  it('removes tracking from links', () => {
    expect(cleanUrl('https://a.com/x?utm_source=fb&fbclid=1&id=2')).toBe('https://a.com/x?id=2');
  });
});

describe('manifest', () => {
  it('gives the extension the ID the API accepts', () => {
    const { key } = JSON.parse(readFileSync('public/manifest.json', 'utf8')) as { key: string };
    const hash = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex');
    const id = [...hash.slice(0, 32)].map((c) => 'abcdefghijklmnop'[parseInt(c, 16)]).join('');
    expect(id).toBe(muvanceExtensionId);
  });
});
