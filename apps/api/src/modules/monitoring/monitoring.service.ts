import { ObjectId, type AnyBulkWriteOperation } from 'mongodb';
import {
  can,
  type ActivityAlertDto,
  type ActivityAlertType,
  type BrowserMonitoringConfig,
  type MonitoringSettings,
  type PersonDayDetailDto,
  type PersonDayDto,
  type SiteCategory,
  type SiteTimeDto,
  type WorkSegmentDto,
  type WorkSegmentInput,
  type WorkState,
} from '@muvance/shared';
import { collections } from '@/db/client';
import type { UserDoc, WorkAlertDoc, WorkSegmentDoc } from '@/db/types';
import { logger } from '@/lib/logger';
import { HttpError } from '@/utils/http-error';
import { activityEmails } from './emails';
import {
  UTC_OFFSET_MINUTES,
  clock,
  cleanUrl,
  dayOf,
  domainOf,
  duration,
  isWorkDay,
  workWindow,
} from './schedule';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const KEEP_DAYS = 90;
/** A segment ending this recently means the person is still online. */
const LIVE_MS = 150_000;
/** Most alert emails per person per day (all alerts still show in Admin). */
const EMAILS_PER_PERSON_PER_DAY = 6;

export const defaultMonitoringSettings: MonitoringSettings = {
  days: [0, 1, 2, 3, 4, 5, 6],
  start: '11:00',
  end: '19:00',
  idleMinutes: 5,
  breakMinutes: 60,
  lateMinutes: 30,
  idleAlertMinutes: 20,
  offlineAlertMinutes: 30,
  notWorkAlertMinutes: 30,
  lowActivityPercent: 60,
  emailAlerts: true,
  dailyReport: true,
  sites: {
    'muvance.com': 'work',
    'business.facebook.com': 'work',
    'adsmanager.facebook.com': 'work',
    'netflix.com': 'not-work',
    'primevideo.com': 'not-work',
    'hoichoi.tv': 'not-work',
    'chorki.com': 'not-work',
    'twitch.tv': 'not-work',
  },
  excludedUserIds: [],
};

// ---- Settings -------------------------------------------------------------

async function getSettings(): Promise<MonitoringSettings> {
  const doc = await collections.monitoringConfig().findOne({ _id: 'monitoring' });
  return { ...defaultMonitoringSettings, ...doc?.settings };
}

/** Category of a domain: an exact entry, or its parent domain's ("m.youtube.com" -> "youtube.com"). */
function categoryOf(
  domain: string | null,
  sites: MonitoringSettings['sites'],
): SiteCategory | null {
  if (!domain) return null;
  if (domain === 'muvance-browser') return 'work';
  let d = domain;
  while (d) {
    const found = sites[d];
    if (found) return found;
    const dot = d.indexOf('.');
    if (dot < 0) break;
    d = d.slice(dot + 1);
  }
  return null;
}

/** People who are monitored: active, not the owner, not excluded in settings. */
function isMonitored(user: Pick<UserDoc, '_id' | 'role' | 'status'>, settings: MonitoringSettings) {
  return (
    user.status === 'active' &&
    user.role !== 'owner' &&
    !settings.excludedUserIds.includes(user._id.toHexString())
  );
}

async function monitoredUsers(settings: MonitoringSettings) {
  const users = await collections
    .users()
    .find({ status: 'active' }, { projection: { name: 1, email: 1, role: 1, status: 1 } })
    .sort({ name: 1 })
    .toArray();
  return users.filter((u) => isMonitored(u, settings));
}

// ---- Day summaries --------------------------------------------------------

type Seg = Pick<WorkSegmentDoc, 'start' | 'end' | 'state' | 'domain' | 'url' | 'title'>;

/**
 * Clips segments to the work window (up to `until`) and removes overlaps (two devices, or a
 * re-sent stretch), keeping the earlier one.
 */
function clip(segments: Seg[], from: number, until: number): Seg[] {
  const sorted = [...segments].sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: Seg[] = [];
  let cursor = from;
  for (const s of sorted) {
    const start = Math.max(s.start.getTime(), cursor);
    const end = Math.min(s.end.getTime(), until);
    if (end - start < 1000) continue;
    out.push({ ...s, start: new Date(start), end: new Date(end) });
    cursor = end;
  }
  return out;
}

const secondsOf = (s: Seg) => (s.end.getTime() - s.start.getTime()) / 1000;
const isWorking = (state: WorkState) => state === 'active' || state === 'other-app';

interface Summary {
  dto: PersonDayDto;
  sites: SiteTimeDto[];
  clipped: Seg[];
  window: { start: number; end: number };
  /** Work-window time elapsed so far, in ms. */
  until: number;
}

function summarize(
  user: Pick<UserDoc, '_id' | 'name' | 'email'>,
  day: string,
  segments: Seg[],
  settings: MonitoringSettings,
  alerts: number,
  now: number,
): Summary {
  const window = workWindow(day, settings);
  const until = Math.max(window.start, Math.min(window.end, now));
  const clipped = clip(segments, window.start, until);

  const seconds: PersonDayDto['seconds'] = {
    active: 0,
    'other-app': 0,
    idle: 0,
    break: 0,
    away: 0,
    offline: 0,
  };
  const sites = new Map<string, { seconds: number; titles: Map<string, number> }>();
  for (const s of clipped) {
    const sec = secondsOf(s);
    seconds[s.state] += sec;
    if (s.state === 'active' && s.domain) {
      const site = sites.get(s.domain) ?? { seconds: 0, titles: new Map<string, number>() };
      site.seconds += sec;
      if (s.title) site.titles.set(s.title, (site.titles.get(s.title) ?? 0) + sec);
      sites.set(s.domain, site);
    }
  }
  const scheduledSeconds = Math.max(0, (until - window.start) / 1000);
  const covered = clipped.reduce((n, s) => n + secondsOf(s), 0);
  seconds.offline = Math.max(0, scheduledSeconds - covered);

  const siteList: SiteTimeDto[] = [...sites.entries()]
    .map(([domain, site]) => ({
      domain,
      seconds: Math.round(site.seconds),
      category: categoryOf(domain, settings.sites),
      titles: [...site.titles.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 25)
        .map(([title, sec]) => ({ title, seconds: Math.round(sec) })),
    }))
    .sort((a, b) => b.seconds - a.seconds);

  const working = clipped.filter((s) => isWorking(s.state));
  const allowedBreak = Math.min(seconds.break, settings.breakMinutes * 60);
  const denominator = Math.max(1, scheduledSeconds - allowedBreak);
  const workingSeconds = seconds.active + seconds['other-app'];

  let now_: PersonDayDto['now'] = null;
  if (day === dayOf(now) && now >= window.start && now <= window.end) {
    const last = [...segments].sort((a, b) => b.end.getTime() - a.end.getTime())[0];
    now_ = last && now - last.end.getTime() <= LIVE_MS ? last.state : 'offline';
  }

  for (const key of Object.keys(seconds) as (keyof typeof seconds)[]) {
    seconds[key] = Math.round(seconds[key]);
  }

  return {
    dto: {
      userId: user._id.toHexString(),
      name: user.name,
      email: user.email,
      day,
      now: now_,
      firstActivity: working[0]?.start.toISOString() ?? null,
      lastActivity: working.at(-1)?.end.toISOString() ?? null,
      seconds,
      scheduledSeconds: Math.round(scheduledSeconds),
      workingPercent: scheduledSeconds
        ? Math.min(100, Math.round((workingSeconds / denominator) * 100))
        : 0,
      notWorkSeconds: siteList
        .filter((s) => s.category === 'not-work')
        .reduce((n, s) => n + s.seconds, 0),
      topSites: siteList.slice(0, 5).map((s) => ({ ...s, titles: s.titles.slice(0, 3) })),
      alerts,
    },
    sites: siteList,
    clipped,
    window,
    until,
  };
}

function parseDay(day: unknown): string {
  if (day === undefined || day === '') return dayOf(Date.now());
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw HttpError.badRequest('Use a date like 2026-12-01');
  }
  return day;
}

const toAlertDto = (doc: WorkAlertDoc, names: Map<string, string>): ActivityAlertDto => ({
  id: doc._id.toHexString(),
  userId: doc.userId.toHexString(),
  userName: names.get(doc.userId.toHexString()) ?? 'Former teammate',
  day: doc.day,
  type: doc.type,
  message: doc.message,
  at: doc.at.toISOString(),
  seen: doc.seen,
});

// ---- Alert engine ---------------------------------------------------------

interface NewAlert {
  type: ActivityAlertType;
  key: string;
  message: string;
  /** Sent by email as it happens (end-of-day ones go in the daily report instead). */
  email: boolean;
}

/** Stretches of `states` (or of no data) that last at least `minMs`, within [from, until]. */
function streaks(
  clipped: Seg[],
  from: number,
  until: number,
  match: (state: WorkState | 'offline') => boolean,
  minMs: number,
) {
  const timeline: { start: number; end: number; state: WorkState | 'offline' }[] = [];
  let cursor = from;
  for (const s of clipped) {
    if (s.start.getTime() > cursor) {
      timeline.push({ start: cursor, end: s.start.getTime(), state: 'offline' });
    }
    timeline.push({ start: s.start.getTime(), end: s.end.getTime(), state: s.state });
    cursor = s.end.getTime();
  }
  if (until > cursor) timeline.push({ start: cursor, end: until, state: 'offline' });

  const found: { start: number; end: number }[] = [];
  let open: { start: number; end: number } | null = null;
  for (const t of timeline) {
    if (match(t.state)) {
      if (open && t.start - open.end < 1000) open.end = t.end;
      else {
        if (open) found.push(open);
        open = { start: t.start, end: t.end };
      }
    } else if (open) {
      found.push(open);
      open = null;
    }
  }
  if (open) found.push(open);
  return found.filter((s) => s.end - s.start >= minMs);
}

function alertsFor(summary: Summary, settings: MonitoringSettings, now: number): NewAlert[] {
  const { dto, clipped, window, until } = summary;
  const first = dto.firstActivity ? Date.parse(dto.firstActivity) : null;
  const name = dto.name;
  const out: NewAlert[] = [];
  const day = dto.day;

  const lateAfter = window.start + settings.lateMinutes * MINUTE;
  if (first && first > lateAfter) {
    out.push({
      type: 'late-start',
      key: `late-start:${day}`,
      message: `${name} started work late, at ${clock(first)} (${duration((first - window.start) / 1000)} after ${clock(window.start)}).`,
      email: true,
    });
  } else if (!first && now >= lateAfter) {
    out.push({
      type: 'late-start',
      key: `late-start:${day}`,
      message: `${name} hasn't started work yet (${settings.lateMinutes} minutes after ${clock(window.start)}).`,
      email: true,
    });
  }

  for (const s of streaks(
    clipped,
    window.start,
    until,
    (st) => st === 'idle' || st === 'away',
    settings.idleAlertMinutes * MINUTE,
  )) {
    const ongoing = s.end >= until - LIVE_MS && until < window.end;
    out.push({
      type: 'idle',
      key: `idle:${new Date(s.start).toISOString()}`,
      message: ongoing
        ? `${name} has been idle since ${clock(s.start)} (${duration((s.end - s.start) / 1000)}, no keyboard or mouse).`
        : `${name} was idle from ${clock(s.start)} to ${clock(s.end)} (${duration((s.end - s.start) / 1000)}).`,
      email: true,
    });
  }

  if (first) {
    for (const s of streaks(
      clipped,
      first,
      until,
      (st) => st === 'offline',
      settings.offlineAlertMinutes * MINUTE,
    )) {
      const ongoing = s.end >= until - 1000 && until < window.end;
      out.push({
        type: 'offline',
        key: `offline:${new Date(s.start).toISOString()}`,
        message: ongoing
          ? `${name} has been offline since ${clock(s.start)} (browser closed or PC off).`
          : `${name} was offline from ${clock(s.start)} to ${clock(s.end)} (${duration((s.end - s.start) / 1000)}).`,
        email: true,
      });
    }
  }

  if (dto.seconds.break > settings.breakMinutes * 60) {
    out.push({
      type: 'long-break',
      key: `long-break:${day}`,
      message: `${name} has taken ${duration(dto.seconds.break)} of breaks today (allowed: ${settings.breakMinutes}m).`,
      email: true,
    });
  }

  if (dto.notWorkSeconds >= settings.notWorkAlertMinutes * 60) {
    const sites = summary.sites
      .filter((s) => s.category === 'not-work')
      .slice(0, 3)
      .map((s) => `${s.domain} ${duration(s.seconds)}`)
      .join(', ');
    out.push({
      type: 'not-work-sites',
      key: `not-work:${day}`,
      message: `${name} has spent ${duration(dto.notWorkSeconds)} on non-work sites today (${sites}).`,
      email: true,
    });
  }

  // After the work day: how the whole day went.
  if (now >= window.end) {
    if (first && dto.workingPercent < settings.lowActivityPercent) {
      out.push({
        type: 'low-activity',
        key: `low-activity:${day}`,
        message: `${name} worked ${dto.workingPercent}% of the day (below ${settings.lowActivityPercent}%).`,
        email: false,
      });
    }
    const last = dto.lastActivity ? Date.parse(dto.lastActivity) : null;
    if (last && last < window.end - 30 * MINUTE) {
      out.push({
        type: 'left-early',
        key: `left-early:${day}`,
        message: `${name} stopped working at ${clock(last)}, before ${clock(window.end)}.`,
        email: false,
      });
    }
  }
  return out;
}

async function managers() {
  const users = await collections
    .users()
    .find({ status: 'active' }, { projection: { name: 1, email: 1, contactEmail: 1, role: 1 } })
    .toArray();
  return users.filter((u) => can(u.role, 'activity:view'));
}

const managerEmails = async () =>
  [
    ...new Set((await managers()).map((m) => m.email ?? m.contactEmail).filter(Boolean)),
  ] as string[];

// ---- Public API -----------------------------------------------------------

export const monitoringService = {
  getSettings,

  async updateSettings(settings: MonitoringSettings, by: UserDoc) {
    const clean: MonitoringSettings = {
      ...settings,
      days: [...new Set(settings.days)].sort(),
      sites: Object.fromEntries(
        Object.entries(settings.sites)
          .map(
            ([d, c]) =>
              [
                d
                  .trim()
                  .toLowerCase()
                  .replace(/^www\./, ''),
                c,
              ] as const,
          )
          .filter(([d]) => /^[a-z0-9.-]+$/.test(d)),
      ),
    };
    await collections.monitoringConfig().updateOne(
      { _id: 'monitoring' },
      {
        $set: { settings: clean, updatedAt: new Date(), updatedBy: by._id },
        $setOnInsert: { lastReportDay: null },
      },
      { upsert: true },
    );
    return clean;
  },

  /** What Muvance Browser needs to track this person. */
  async browserConfig(user: UserDoc): Promise<BrowserMonitoringConfig> {
    const settings = await getSettings();
    const today = dayOf(Date.now());
    const breaks = await collections
      .workSegments()
      .find({ userId: user._id, day: today, state: 'break' }, { projection: { start: 1, end: 1 } })
      .toArray();
    return {
      monitored: isMonitored(user, settings),
      days: settings.days,
      start: settings.start,
      end: settings.end,
      utcOffsetMinutes: UTC_OFFSET_MINUTES,
      idleMinutes: settings.idleMinutes,
      breakMinutes: settings.breakMinutes,
      breakUsedSeconds: Math.round(
        breaks.reduce((n, b) => n + (b.end.getTime() - b.start.getTime()) / 1000, 0),
      ),
      reminderEveryMinutes: 180,
      autoLockMinutes: 30,
    };
  },

  /** Stores segments from Muvance Browser. Ignored for people who aren't monitored. */
  async ingest(user: UserDoc, device: string, segments: WorkSegmentInput[]) {
    const settings = await getSettings();
    if (!isMonitored(user, settings) || segments.length === 0) return 0;
    const now = Date.now();
    const ops: AnyBulkWriteOperation<WorkSegmentDoc>[] = [];
    for (const s of segments) {
      const start = Date.parse(s.start);
      let end = Date.parse(s.end);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      end = Math.min(end, now + MINUTE, start + 30 * MINUTE);
      if (end <= start || start < now - 3 * DAY) continue;
      const isWeb = s.state === 'active';
      const url = isWeb ? cleanUrl(s.url) : null;
      ops.push({
        updateOne: {
          filter: { userId: user._id, clientId: s.id },
          update: {
            $set: {
              day: dayOf(start),
              start: new Date(start),
              end: new Date(end),
              state: s.state,
              domain: isWeb ? domainOf(s.url) : null,
              url,
              title: isWeb ? (s.title?.slice(0, 300) ?? null) : null,
              device: device.slice(0, 100),
            },
            $setOnInsert: {
              _id: new ObjectId(),
              userId: user._id,
              clientId: s.id,
              expiresAt: new Date(start + KEEP_DAYS * DAY),
            },
          },
          upsert: true,
        },
      });
    }
    if (ops.length) await collections.workSegments().bulkWrite(ops, { ordered: false });
    return ops.length;
  },

  async overview(dayInput: unknown): Promise<PersonDayDto[]> {
    const day = parseDay(dayInput);
    const settings = await getSettings();
    const users = await monitoredUsers(settings);
    const [segments, alerts] = await Promise.all([
      collections
        .workSegments()
        .find({ day, userId: { $in: users.map((u) => u._id) } })
        .toArray(),
      collections
        .workAlerts()
        .aggregate<{ _id: ObjectId; n: number }>([
          { $match: { day } },
          { $group: { _id: '$userId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const now = Date.now();
    return users.map((user) => {
      const own = segments.filter((s) => s.userId.equals(user._id));
      const n = alerts.find((a) => a._id.equals(user._id))?.n ?? 0;
      return summarize(user, day, own, settings, n, now).dto;
    });
  },

  async person(userId: string, dayInput: unknown): Promise<PersonDayDetailDto> {
    if (!ObjectId.isValid(userId)) throw HttpError.notFound('Person not found');
    const day = parseDay(dayInput);
    const settings = await getSettings();
    const user = await collections.users().findOne({ _id: new ObjectId(userId) });
    if (!user) throw HttpError.notFound('Person not found');
    const [segments, alerts] = await Promise.all([
      collections.workSegments().find({ day, userId: user._id }).toArray(),
      collections.workAlerts().find({ day, userId: user._id }).sort({ at: 1 }).toArray(),
    ]);
    const summary = summarize(user, day, segments, settings, alerts.length, Date.now());

    // Consecutive stretches of the same thing become one row.
    const merged: WorkSegmentDto[] = [];
    for (const s of summary.clipped) {
      const prev = merged.at(-1);
      if (
        prev &&
        prev.state === s.state &&
        prev.url === s.url &&
        prev.title === s.title &&
        Date.parse(prev.end) >= s.start.getTime() - 1000
      ) {
        prev.end = s.end.toISOString();
      } else {
        merged.push({
          start: s.start.toISOString(),
          end: s.end.toISOString(),
          state: s.state,
          domain: s.domain,
          url: s.url,
          title: s.title,
        });
      }
    }
    const names = new Map([[user._id.toHexString(), user.name]]);
    return {
      ...summary.dto,
      sites: summary.sites,
      segments: merged.slice(-3000),
      alertList: alerts.map((a) => toAlertDto(a, names)),
      workStart: new Date(summary.window.start).toISOString(),
      workEnd: new Date(summary.window.end).toISOString(),
    };
  },

  async alerts(limit = 200): Promise<ActivityAlertDto[]> {
    const docs = await collections
      .workAlerts()
      .find({})
      .sort({ at: -1 })
      .limit(Math.min(Math.max(limit, 1), 500))
      .toArray();
    const users = await collections
      .users()
      .find({ _id: { $in: [...new Set(docs.map((d) => d.userId))] } }, { projection: { name: 1 } })
      .toArray();
    const names = new Map(users.map((u) => [u._id.toHexString(), u.name]));
    return docs.map((d) => toAlertDto(d, names));
  },

  async markSeen(ids: string[] | null) {
    const filter = ids
      ? { _id: { $in: ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id)) } }
      : { seen: false };
    await collections.workAlerts().updateMany(filter, { $set: { seen: true } });
  },

  async people() {
    const settings = await getSettings();
    const users = await collections
      .users()
      .find({ status: 'active' }, { projection: { name: 1, role: 1, status: 1, email: 1 } })
      .sort({ name: 1 })
      .toArray();
    return users.map((u) => ({
      id: u._id.toHexString(),
      name: u.name,
      email: u.email,
      role: u.role,
      monitored: isMonitored(u, settings),
    }));
  },

  /**
   * Every few minutes: raise alerts for today, email managers, and after the work day send the
   * daily report once. Never throws.
   */
  async run(now = Date.now()) {
    try {
      const settings = await getSettings();
      const day = dayOf(now);
      if (!isWorkDay(day, settings)) return;
      const window = workWindow(day, settings);
      if (now < window.start + 5 * MINUTE) return;

      const users = await monitoredUsers(settings);
      const segments = await collections
        .workSegments()
        .find({ day, userId: { $in: users.map((u) => u._id) } })
        .toArray();
      const emailedToday = await collections
        .workAlerts()
        .aggregate<{ _id: ObjectId; n: number }>([
          { $match: { day, emailed: true } },
          { $group: { _id: '$userId', n: { $sum: 1 } } },
        ])
        .toArray();

      const toEmail: { user: string; message: string }[] = [];
      for (const user of users) {
        const own = segments.filter((s) => s.userId.equals(user._id));
        const summary = summarize(user, day, own, settings, 0, now);
        let emailed = emailedToday.find((e) => e._id.equals(user._id))?.n ?? 0;
        for (const alert of alertsFor(summary, settings, now)) {
          const sendEmail =
            alert.email && settings.emailAlerts && emailed < EMAILS_PER_PERSON_PER_DAY;
          const result = await collections.workAlerts().updateOne(
            { userId: user._id, key: alert.key },
            {
              $setOnInsert: {
                _id: new ObjectId(),
                day,
                type: alert.type,
                message: alert.message,
                at: new Date(now),
                seen: false,
                emailed: sendEmail,
                expiresAt: new Date(now + KEEP_DAYS * DAY),
              },
            },
            { upsert: true },
          );
          if (result.upsertedCount && sendEmail) {
            emailed += 1;
            toEmail.push({ user: user.name, message: alert.message });
          }
        }
      }
      if (toEmail.length) await activityEmails.sendAlerts(await managerEmails(), toEmail);

      // The daily report, once, 30 minutes after the work day ends.
      if (settings.dailyReport && now >= window.end + 30 * MINUTE) {
        const claimed = await collections
          .monitoringConfig()
          .updateOne(
            { _id: 'monitoring', lastReportDay: { $ne: day } },
            { $set: { lastReportDay: day } },
          );
        if (!claimed.matchedCount) {
          // No settings saved yet: create the document, then claim.
          const created = await collections.monitoringConfig().updateOne(
            { _id: 'monitoring' },
            {
              $setOnInsert: {
                settings,
                lastReportDay: day,
                updatedAt: new Date(),
                updatedBy: null,
              },
            },
            { upsert: true },
          );
          if (!created.upsertedCount) return;
        }
        const people = await this.overview(day);
        const alerts = await collections.workAlerts().find({ day }).sort({ at: 1 }).toArray();
        const names = new Map(users.map((u) => [u._id.toHexString(), u.name]));
        await activityEmails.sendDailyReport(
          await managerEmails(),
          day,
          people,
          alerts.map((a) => toAlertDto(a, names)),
        );
      }
    } catch (error) {
      logger.warn({ err: error }, 'Activity monitoring run failed');
    }
  },
};
