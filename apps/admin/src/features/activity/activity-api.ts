import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ActivityAlertDto,
  MonitoringSettings,
  PersonDayDetailDto,
  PersonDayDto,
  Role,
  WorkState,
} from '@muvance/shared';
import { api, toQuery } from '@/lib/api-client';

/** Live views refresh every minute (the browser uploads every minute). */
const LIVE = 60_000;

export const useActivityOverview = (day: string) =>
  useQuery({
    queryKey: ['activity', 'overview', day],
    queryFn: () => api.get<PersonDayDto[]>(`/activity/overview${toQuery({ day })}`),
    refetchInterval: LIVE,
    placeholderData: (previous) => previous,
  });

export const usePersonActivity = (id: string, day: string) =>
  useQuery({
    queryKey: ['activity', 'person', id, day],
    queryFn: () => api.get<PersonDayDetailDto>(`/activity/people/${id}${toQuery({ day })}`),
    refetchInterval: LIVE,
    placeholderData: (previous) => previous,
  });

export const useActivityAlerts = () =>
  useQuery({
    queryKey: ['activity', 'alerts'],
    queryFn: () => api.get<ActivityAlertDto[]>('/activity/alerts?limit=300'),
    refetchInterval: LIVE,
  });

export function useMarkAlertsSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[] | null) => api.post('/activity/alerts/seen', { ids }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['activity', 'alerts'] }),
  });
}

export const useMonitoringSettings = () =>
  useQuery({
    queryKey: ['activity', 'settings'],
    queryFn: () => api.get<MonitoringSettings>('/activity/settings'),
  });

export function useSaveMonitoringSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: MonitoringSettings) =>
      api.put<MonitoringSettings>('/activity/settings', settings),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['activity'] }),
  });
}

export const useMonitoredPeople = () =>
  useQuery({
    queryKey: ['activity', 'people'],
    queryFn: () =>
      api.get<{ id: string; name: string; email: string | null; role: Role; monitored: boolean }[]>(
        '/activity/people',
      ),
  });

// ---- Display helpers ---------------------------------------------------------

const TZ = 'Asia/Dhaka';
const clockFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hour: 'numeric',
  minute: '2-digit',
});
const dayFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});

/** "2:05 PM" in Bangladesh time. */
export const clock = (iso: string | number) => clockFmt.format(new Date(iso));

/** "Monday, December 1" for "2026-12-01". */
export const dayLabel = (day: string) => dayFmt.format(new Date(`${day}T00:00:00Z`));

/** Today in Bangladesh, "YYYY-MM-DD". */
export const todayInDhaka = () => new Date(Date.now() + 6 * 60 * 60_000).toISOString().slice(0, 10);

export const shiftDay = (day: string, by: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);

/** 4200 -> "1h 10m". */
export function hm(seconds: number) {
  if (seconds > 0 && seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Colours per state, used by the timeline, legends and status dots. */
export const STATE_COLORS: Record<WorkState | 'offline', string> = {
  active: '#3fe3a6',
  'other-app': '#5ce1ff',
  idle: '#ffb547',
  away: '#ff8a5c',
  break: '#a78bfa',
  offline: '#ff5f7a',
};
