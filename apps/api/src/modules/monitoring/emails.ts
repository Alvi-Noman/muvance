import { workStateLabels, type ActivityAlertDto, type PersonDayDto } from '@muvance/shared';
import { env } from '@/config/env';
import { logger } from '@/lib/logger';
import { canSendAsMuvance, systemMailer } from '@/modules/chat/mailer';
import { clock, duration } from './schedule';

const FROM = 'Muvance Activity';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4f4f6;font-family:Inter,Segoe UI,Arial,sans-serif;color:#15151a">
<div style="max-width:760px;margin:0 auto;padding:28px 16px">
<p style="font-weight:600;font-size:14px;margin:0 0 18px;letter-spacing:.04em">MUVANCE · ACTIVITY</p>
<div style="background:#fff;border:1px solid #e6e6ec;border-radius:16px;padding:24px">
<h1 style="font-size:19px;line-height:1.3;margin:0 0 14px">${escape(title)}</h1>
${body}
<p style="margin:22px 0 0"><a href="${env.ADMIN_URL}/activity" style="display:inline-block;background:#5b4dff;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:10px">Open Activity in Admin</a></p>
</div>
<p style="font-size:12px;color:#8a8a96;margin:16px 4px 0">From Muvance Browser's work activity monitoring. Change alerts in Admin → Activity → Settings.</p>
</div></body></html>`;
}

async function send(to: string[], subject: string, html: string, text: string) {
  if (!to.length) return;
  if (!canSendAsMuvance()) {
    logger.warn('Activity email not sent: the outgoing mail relay is not configured');
    return;
  }
  for (const address of to) {
    await systemMailer
      .send({ to: address, subject, html, text }, FROM)
      .catch((error: unknown) =>
        logger.warn({ err: error, to: address }, 'Could not send an activity email'),
      );
  }
}

const pct = (n: number) => `${n}%`;

export const activityEmails = {
  /** Alerts as they happen (several people's at once, one email). */
  async sendAlerts(to: string[], alerts: { user: string; message: string }[]) {
    const subject =
      alerts.length === 1
        ? `Activity alert: ${alerts[0]!.user}`
        : `${alerts.length} activity alerts`;
    const html = layout(
      subject,
      `<ul style="padding-left:18px;margin:0">${alerts
        .map(
          (a) =>
            `<li style="margin:0 0 8px;font-size:15px;line-height:1.5">${escape(a.message)}</li>`,
        )
        .join('')}</ul>`,
    );
    const text = alerts.map((a) => `- ${a.message}`).join('\n');
    await send(to, subject, html, `${text}\n\n${env.ADMIN_URL}/activity`);
  },

  /** Everyone's day in one table, plus the day's alerts. */
  async sendDailyReport(
    to: string[],
    day: string,
    people: PersonDayDto[],
    alerts: ActivityAlertDto[],
  ) {
    const sorted = [...people].sort((a, b) => a.workingPercent - b.workingPercent);
    const th = (t: string) =>
      `<th style="text-align:left;font-size:11px;color:#6b6b78;font-weight:600;padding:6px 8px;border-bottom:1px solid #e6e6ec;white-space:nowrap">${t}</th>`;
    const td = (t: string, strong = false) =>
      `<td style="font-size:13px;padding:7px 8px;border-bottom:1px solid #f0f0f4;white-space:nowrap${strong ? ';font-weight:600' : ''}">${t}</td>`;
    const rows = sorted
      .map((p) => {
        const low = p.workingPercent < 60;
        return `<tr>${[
          td(escape(p.name), true),
          td(
            `<span style="color:${low ? '#d92d4c' : '#0f9f6e'};font-weight:600">${pct(p.workingPercent)}</span>`,
          ),
          td(p.firstActivity ? clock(Date.parse(p.firstActivity)) : '—'),
          td(p.lastActivity ? clock(Date.parse(p.lastActivity)) : '—'),
          td(duration(p.seconds.active)),
          td(duration(p.seconds['other-app'])),
          td(duration(p.seconds.idle + p.seconds.away)),
          td(duration(p.seconds.break)),
          td(duration(p.seconds.offline)),
          td(String(p.alerts)),
        ].join('')}</tr>`;
      })
      .join('');
    const table = `<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%"><thead><tr>${[
      'Person',
      'Working',
      'Started',
      'Last active',
      'Browser',
      'Other apps',
      'Idle',
      'Breaks',
      'Offline',
      'Alerts',
    ]
      .map(th)
      .join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;

    const alertList = alerts.length
      ? `<h2 style="font-size:15px;margin:22px 0 8px">Alerts today</h2><ul style="padding-left:18px;margin:0">${alerts
          .map(
            (a) =>
              `<li style="margin:0 0 6px;font-size:14px;line-height:1.5"><span style="color:#8a8a96">${clock(Date.parse(a.at))}</span> ${escape(a.message)}</li>`,
          )
          .join('')}</ul>`
      : '<p style="font-size:14px;color:#0f9f6e;margin:18px 0 0">No alerts today.</p>';

    const sites = sorted
      .filter((p) => p.topSites.length)
      .map(
        (p) =>
          `<p style="font-size:13px;margin:0 0 6px"><strong>${escape(p.name)}:</strong> ${p.topSites
            .map((s) => `${escape(s.domain)} ${duration(s.seconds)}`)
            .join(' · ')}</p>`,
      )
      .join('');

    const subject = `Daily activity report · ${day}`;
    const html = layout(
      subject,
      `<p style="font-size:13px;color:#6b6b78;margin:0 0 14px">Working = time in Muvance Browser or other apps, as a share of the work day (allowed breaks not counted). Idle = no keyboard or mouse, or PC locked. ${escape(workStateLabels.offline)} = browser closed or PC off.</p>${table}${alertList}${
        sites ? `<h2 style="font-size:15px;margin:22px 0 8px">Most-used sites</h2>${sites}` : ''
      }`,
    );
    const text = sorted
      .map(
        (p) =>
          `${p.name}: working ${pct(p.workingPercent)}, browser ${duration(p.seconds.active)}, other apps ${duration(p.seconds['other-app'])}, idle ${duration(p.seconds.idle + p.seconds.away)}, breaks ${duration(p.seconds.break)}, offline ${duration(p.seconds.offline)}, alerts ${p.alerts}`,
      )
      .join('\n');
    await send(to, subject, html, `${text}\n\n${env.ADMIN_URL}/activity`);
  },
};
