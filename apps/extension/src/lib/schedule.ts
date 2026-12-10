import type { BrowserMonitoringConfig } from '@muvance/shared';

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Shifts a time so its UTC fields read as the company's local time. */
const local = (now: number, offsetMinutes: number) => new Date(now + offsetMinutes * 60_000);

const localDay = (now: number, offsetMinutes: number) =>
  local(now, offsetMinutes).toISOString().slice(0, 10);

export function inWorkHours(config: BrowserMonitoringConfig | null, now: number): boolean {
  if (!config?.monitored) return false;
  const d = local(now, config.utcOffsetMinutes);
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  return (
    config.days.includes(d.getUTCDay()) &&
    minutes >= toMinutes(config.start) &&
    minutes < toMinutes(config.end)
  );
}

/** A reminder at the start of each work day, then every few hours. */
export function reminderDue(config: BrowserMonitoringConfig, lastAt: number, now: number): boolean {
  return (
    localDay(lastAt, config.utcOffsetMinutes) !== localDay(now, config.utcOffsetMinutes) ||
    now - lastAt >= config.reminderEveryMinutes * 60_000
  );
}
