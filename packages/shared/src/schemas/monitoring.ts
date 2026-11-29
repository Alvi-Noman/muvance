import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Work activity monitoring (Muvance Browser)                          */
/* ------------------------------------------------------------------ */

/**
 * What a person was doing during a stretch of work time:
 * - active: using Muvance Browser (or watching a video / in a call in it)
 * - other-app: using the PC, but another program (Excel, Photoshop…)
 * - idle: no keyboard or mouse anywhere for the idle limit
 * - break: they pressed "Take a break"
 * - away: the PC was locked or asleep
 * Time with no data at all (browser closed, PC off) is "offline".
 */
export const workStates = ['active', 'other-app', 'idle', 'break', 'away'] as const;
export type WorkState = (typeof workStates)[number];

export const workStateLabels: Record<WorkState | 'offline', string> = {
  active: 'Working in browser',
  'other-app': 'Working in another app',
  idle: 'Idle',
  break: 'On break',
  away: 'PC locked',
  offline: 'Offline',
};

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');

export const siteCategories = ['work', 'not-work'] as const;
export type SiteCategory = (typeof siteCategories)[number];

export const monitoringSettingsSchema = z
  .object({
    /** Days monitored: 0 = Sunday … 6 = Saturday. */
    days: z.array(z.number().int().min(0).max(6)).max(7),
    start: time,
    end: time,
    /** Minutes without keyboard or mouse before someone counts as idle. */
    idleMinutes: z.number().int().min(1).max(60),
    /** Break time allowed per day, in minutes. */
    breakMinutes: z.number().int().min(0).max(240),
    /** Alert when someone hasn't started this many minutes after the start time. */
    lateMinutes: z.number().int().min(5).max(240),
    /** Alert after this many minutes idle in a row. */
    idleAlertMinutes: z.number().int().min(5).max(240),
    /** Alert after this many minutes offline in a row (after they started). */
    offlineAlertMinutes: z.number().int().min(5).max(240),
    /** Alert after this many minutes on "not work" sites in a day. */
    notWorkAlertMinutes: z.number().int().min(5).max(480),
    /** End-of-day alert when working time is below this share of the day. */
    lowActivityPercent: z.number().int().min(10).max(100),
    /** Email managers as alerts happen (they always appear in Admin). */
    emailAlerts: z.boolean(),
    /** Email managers a report of everyone's day, 30 minutes after the end time. */
    dailyReport: z.boolean(),
    /** Sites a manager has labelled, by domain (e.g. "youtube.com"). */
    sites: z.record(z.string().min(1).max(253), z.enum(siteCategories)),
    /** People who are not monitored (account ids). */
    excludedUserIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(500),
  })
  .refine((s) => s.start < s.end, { message: 'The end time must be after the start time' });
export type MonitoringSettings = z.infer<typeof monitoringSettingsSchema>;

/** What Muvance Browser needs to know to track (from GET /api/activity/browser/config). */
export interface BrowserMonitoringConfig {
  monitored: boolean;
  days: number[];
  start: string;
  end: string;
  /** Bangladesh: +360. */
  utcOffsetMinutes: number;
  idleMinutes: number;
  breakMinutes: number;
  /** Break time already taken today, in seconds. */
  breakUsedSeconds: number;
  /** How often the browser reminds people that their activity is shared. */
  reminderEveryMinutes: number;
  /** Sign out after this many minutes without keyboard or mouse (any time). */
  autoLockMinutes: number;
}

export const workSegmentSchema = z.object({
  /** Made by the browser, so a retried upload doesn't count twice. */
  id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  state: z.enum(workStates),
  url: z.string().max(2000).nullable(),
  title: z.string().max(500).nullable(),
});
export type WorkSegmentInput = z.infer<typeof workSegmentSchema>;

export const workSegmentsUploadSchema = z.object({
  segments: z.array(workSegmentSchema).max(500),
});

export const activityAlertTypes = [
  'late-start',
  'idle',
  'offline',
  'long-break',
  'not-work-sites',
  'low-activity',
  'left-early',
] as const;
export type ActivityAlertType = (typeof activityAlertTypes)[number];

export interface ActivityAlertDto {
  id: string;
  userId: string;
  userName: string;
  day: string;
  type: ActivityAlertType;
  message: string;
  at: string;
  seen: boolean;
}

export interface SiteTimeDto {
  domain: string;
  seconds: number;
  category: SiteCategory | null;
  /** Page titles seen on this site, most time first. */
  titles: { title: string; seconds: number }[];
}

export interface PersonDayDto {
  userId: string;
  name: string;
  email: string | null;
  day: string;
  /** What they are doing right now (today only). */
  now: WorkState | 'offline' | null;
  firstActivity: string | null;
  lastActivity: string | null;
  /** Seconds in each state during work hours (so far, for today). */
  seconds: Record<WorkState | 'offline', number>;
  /** Work-hours seconds elapsed (so far, for today). */
  scheduledSeconds: number;
  /** Working (browser + other apps) as a share of the elapsed work time, 0-100. */
  workingPercent: number;
  notWorkSeconds: number;
  topSites: SiteTimeDto[];
  alerts: number;
}

export interface WorkSegmentDto {
  start: string;
  end: string;
  state: WorkState;
  domain: string | null;
  url: string | null;
  title: string | null;
}

export interface PersonDayDetailDto extends PersonDayDto {
  sites: SiteTimeDto[];
  segments: WorkSegmentDto[];
  alertList: ActivityAlertDto[];
  workStart: string;
  workEnd: string;
}
