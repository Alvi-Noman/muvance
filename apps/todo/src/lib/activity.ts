import { useEffect, useState } from 'react';
import {
  jobRoleLabels,
  todoActivityKindLabels,
  type TodoActivityDto,
  type TodoActivityEntryDto,
  type TodoPersonDto,
} from '@muvance/shared';

/**
 * Daily activity: what each person did, day by day. Tasks ticked off in To-do and calls, notes
 * and other work in the Admin CRM. The last copy of each period is kept, so it still shows
 * offline. Exports: a branded PDF (via the print dialog), a CSV for Excel, and the phone's
 * share sheet.
 */

export type Period = 'day' | 'week' | 'month';

/* ------------------------------------------------------------------ */
/* Dates (the device's own days: the team is in Dhaka)                 */
/* ------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const plusDays = (key: string, n: number) => {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

/** The days a period covers, around `anchor`. Weeks start on Saturday (the working week). */
export function rangeOf(period: Period, anchor: string): { from: string; to: string } {
  const d = parseDay(anchor);
  if (period === 'day') return { from: anchor, to: anchor };
  if (period === 'week') {
    const back = (d.getDay() + 1) % 7; // Saturday → 0
    const from = plusDays(anchor, -back);
    return { from, to: plusDays(from, 6) };
  }
  const from = dayKey(new Date(d.getFullYear(), d.getMonth(), 1));
  return { from, to: dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
}

export function shiftAnchor(period: Period, anchor: string, step: number) {
  if (period === 'day') return plusDays(anchor, step);
  if (period === 'week') return plusDays(anchor, step * 7);
  const d = parseDay(anchor);
  return dayKey(new Date(d.getFullYear(), d.getMonth() + step, 1));
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const shortFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export const formatDayTitle = (key: string) => dayFmt.format(parseDay(key));
export const formatClock = (iso: string) => timeFmt.format(new Date(iso));

export function formatPeriod(period: Period, from: string, to: string) {
  const today = dayKey(new Date());
  if (period === 'day') {
    if (from === today) return 'Today';
    if (from === plusDays(today, -1)) return 'Yesterday';
    return dayFmt.format(parseDay(from));
  }
  if (period === 'month') return monthFmt.format(parseDay(from));
  const year = parseDay(to).getFullYear();
  return `${shortFmt.format(parseDay(from))} – ${shortFmt.format(parseDay(to))} ${year}`;
}

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

const cacheKey = (q: string) => `muvance-todo-activity:${q}`;

function cached(q: string): TodoActivityDto | null {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(q)) ?? 'null') as TodoActivityDto | null;
  } catch {
    return null;
  }
}

/** Keeps the last few periods only: the copies are for offline use, not an archive. */
function remember(q: string, data: TodoActivityDto) {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('muvance-todo-activity:'));
    for (const k of keys.slice(0, Math.max(0, keys.length - 12))) localStorage.removeItem(k);
    localStorage.setItem(cacheKey(q), JSON.stringify(data));
  } catch {
    // Storage full: it just won't show offline.
  }
}

export function useActivity(from: string, to: string, userId: string | null) {
  const q = new URLSearchParams({ from, to, ...(userId ? { userId } : {}) }).toString();
  const [state, setState] = useState<{
    q: string;
    data: TodoActivityDto | null;
    loading: boolean;
    error: string | null;
  }>(() => ({ q, data: cached(q), loading: true, error: null }));
  const [tick, setTick] = useState(0);

  if (state.q !== q) setState({ q, data: cached(q), loading: true, error: null });

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/todo/activity?${q}`, { credentials: 'include' });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          throw new Error(body?.error?.message ?? 'Could not load the activity');
        }
        const data = (await res.json()) as TodoActivityDto;
        remember(q, data);
        if (alive) setState({ q, data, loading: false, error: null });
      } catch (error) {
        if (!alive) return;
        const offline = !navigator.onLine || error instanceof TypeError;
        setState((s) => ({
          ...s,
          loading: false,
          error: offline
            ? 'You’re offline: this is the last copy saved here.'
            : error instanceof Error
              ? error.message
              : 'Could not load the activity',
        }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [q, tick]);

  useEffect(() => {
    const again = () => setTick((t) => t + 1);
    window.addEventListener('online', again);
    window.addEventListener('focus', again);
    return () => {
      window.removeEventListener('online', again);
      window.removeEventListener('focus', again);
    };
  }, []);

  return { ...state, reload: () => setTick((t) => t + 1) };
}

/* ------------------------------------------------------------------ */
/* Summaries                                                           */
/* ------------------------------------------------------------------ */

export interface Stats {
  tasks: number;
  calls: number;
  connected: number;
  notes: number;
  other: number;
  total: number;
}

export function statsOf(entries: TodoActivityEntryDto[]): Stats {
  const s: Stats = { tasks: 0, calls: 0, connected: 0, notes: 0, other: 0, total: entries.length };
  for (const e of entries) {
    if (e.kind === 'task') s.tasks++;
    else if (e.kind === 'call') {
      s.calls++;
      if (e.outcome === 'connected') s.connected++;
    } else if (e.kind === 'note') s.notes++;
    else s.other++;
  }
  return s;
}

/** Entries by day, newest day first; each day in time order. */
export function byDay(entries: TodoActivityEntryDto[]) {
  const days = new Map<string, TodoActivityEntryDto[]>();
  for (const e of entries) {
    const key = dayKey(new Date(e.at));
    days.set(key, [...(days.get(key) ?? []), e]);
  }
  return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

export const roleOf = (p: TodoPersonDto) => (p.jobRole ? jobRoleLabels[p.jobRole] : '');

/** 'Task done', 'Call', 'Note'… (a call's outcome is its title). */
export const kindLabel = (e: TodoActivityEntryDto) => todoActivityKindLabels[e.kind];

export function statsLine(s: Stats) {
  const parts = [];
  if (s.tasks) parts.push(`${s.tasks} ${s.tasks === 1 ? 'task' : 'tasks'} done`);
  if (s.calls) parts.push(`${s.calls} ${s.calls === 1 ? 'call' : 'calls'} (${s.connected} talked)`);
  if (s.notes) parts.push(`${s.notes} ${s.notes === 1 ? 'note' : 'notes'}`);
  if (s.other) parts.push(`${s.other} other`);
  return parts.join(' · ') || 'Nothing recorded';
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export interface ReportInput {
  data: TodoActivityDto;
  period: Period;
  /** Shown as who made it. */
  by: string;
}

const fileBase = ({ data }: ReportInput) => {
  const who = data.people.length === 1 ? data.people[0]!.name.trim().replace(/\s+/g, '_') : 'Team';
  const when = data.from === data.to ? data.from : `${data.from}_to_${data.to}`;
  return `Activity_${who}_${when}`;
};

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function toCsv({ data }: ReportInput) {
  const people = new Map(data.people.map((p) => [p.id, p]));
  const rows = [['Date', 'Time', 'Person', 'Role', 'Type', 'Client / lead', 'What', 'Notes']];
  for (const e of data.entries) {
    const p = people.get(e.personId);
    rows.push([
      dayKey(new Date(e.at)),
      formatClock(e.at),
      p?.name ?? '',
      p ? roleOf(p) : '',
      kindLabel(e),
      e.client ?? 'Personal',
      e.title,
      e.detail,
    ]);
  }
  // The BOM makes Excel read Bangla and other non-English text correctly.
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function downloadCsv(input: ReportInput) {
  download(new Blob([toCsv(input)], { type: 'text/csv;charset=utf-8' }), `${fileBase(input)}.csv`);
}

/** A plain-text summary for WhatsApp, email or chat. */
export function toText({ data, period }: ReportInput) {
  const out = [`Activity: ${formatPeriod(period, data.from, data.to)}`];
  for (const p of data.people) {
    const mine = data.entries.filter((e) => e.personId === p.id);
    if (data.people.length > 1 && !mine.length) continue;
    out.push('', `*${p.name}*${p.jobRole ? ` (${roleOf(p)})` : ''}`, statsLine(statsOf(mine)));
    for (const [day, entries] of byDay(mine)) {
      if (data.from !== data.to) out.push('', formatDayTitle(day));
      for (const e of entries) {
        const client = e.client ? ` · ${e.client}` : '';
        out.push(`• ${formatClock(e.at)} ${kindLabel(e)}: ${e.title}${client}`);
        if (e.detail) out.push(`   ${e.detail.replace(/\s*\n\s*/g, ' ')}`);
      }
    }
  }
  if (!data.entries.length) out.push('', 'Nothing recorded.');
  return out.join('\n');
}

/** The phone's share sheet (WhatsApp, Gmail…): the summary, with the CSV attached if it can. */
export async function share(input: ReportInput): Promise<'shared' | 'copied' | 'cancelled'> {
  const text = toText(input);
  const file = new File([toCsv(input)], `${fileBase(input)}.csv`, { type: 'text/csv' });
  try {
    if (navigator.canShare?.({ files: [file], text })) {
      await navigator.share({ files: [file], text, title: 'Activity report' });
      return 'shared';
    }
    if (navigator.share) {
      await navigator.share({ text, title: 'Activity report' });
      return 'shared';
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const LOGO =
  '<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 46" fill="#111111"><polygon points="11.3,17.0 30.9,17.0 19.6,45.9 0.0,45.9"/><polygon points="39.5,17.0 59.1,17.0 47.8,45.9 28.2,45.9"/><polygon points="74.8,0.0 94.4,0.0 76.2,45.9 56.6,45.9"/></svg>';

/** The report as printable HTML, in the Muvance document style (as the offer letter). */
export function reportHtml({ data, period, by }: ReportInput) {
  const periodText = formatPeriod(period, data.from, data.to);
  const generated = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date());
  const team = data.people.length > 1;
  const sections = data.people
    .map((p) => {
      const mine = data.entries.filter((e) => e.personId === p.id);
      if (team && !mine.length) return '';
      const s = statsOf(mine);
      const days = byDay(mine)
        .map(
          ([day, entries]) => `
          <h3>${esc(formatDayTitle(day))}<span>${esc(statsLine(statsOf(entries)))}</span></h3>
          <table class="rows">
            <thead><tr><th style="width:11%">Time</th><th style="width:19%">Type</th><th style="width:24%">Client / lead</th><th>What happened</th></tr></thead>
            <tbody>${entries
              .map(
                (e) => `
              <tr>
                <td class="muted">${esc(formatClock(e.at))}</td>
                <td><span class="pill ${e.kind}${e.outcome === 'connected' ? ' ok' : ''}">${esc(kindLabel(e))}</span></td>
                <td>${e.client ? esc(e.client) : '<span class="muted">Personal</span>'}</td>
                <td><strong>${esc(e.title)}</strong>${e.detail ? `<small>${esc(e.detail)}</small>` : ''}</td>
              </tr>`,
              )
              .join('')}
            </tbody>
          </table>`,
        )
        .join('');
      return `
        <section class="person">
          <div class="who">
            <div><div class="name">${esc(p.name)}</div><div class="role">${esc(roleOf(p) || 'Team member')}</div></div>
          </div>
          <div class="stats">
            <div><span class="label">Tasks done</span><span class="num">${s.tasks}</span></div>
            <div><span class="label">Calls</span><span class="num">${s.calls}</span></div>
            <div><span class="label">Talked to</span><span class="num">${s.connected}</span></div>
            <div><span class="label">Notes &amp; other</span><span class="num">${s.notes + s.other}</span></div>
          </div>
          ${days || '<p class="muted">Nothing recorded in this period.</p>'}
        </section>`;
    })
    .join('');

  const title = team ? 'Team activity report' : 'Activity report';
  return `
<style>
  .mv-report{ --ink:#171721; --ink-2:#4A4A5A; --muted:#80808F; --line:#E7E7EE; --soft:#F6F6F9; --accent:#5266EB;
    font-family:"Inter",-apple-system,"Segoe UI",Helvetica,Arial,sans-serif; color:var(--ink-2);
    font-size:9.5pt; line-height:1.5; -webkit-font-smoothing:antialiased; font-feature-settings:"ss01","cv11","tnum";
    -webkit-print-color-adjust:exact; print-color-adjust:exact; background:#fff; }
  .mv-report *{ box-sizing:border-box; }
  .mv-report header{ display:flex; justify-content:space-between; align-items:flex-start; }
  .mv-report .brand{ display:flex; align-items:center; gap:10px; }
  .mv-report .logo{ height:22px; width:auto; display:block; }
  .mv-report .wordmark{ font-weight:600; font-size:15px; color:var(--ink); letter-spacing:-.01em; }
  .mv-report .from{ text-align:right; font-size:8.5pt; color:var(--muted); line-height:1.55; }
  .mv-report .from strong{ color:var(--ink); font-weight:500; }
  .mv-report .title{ margin:7mm 0 1mm; font-size:22pt; font-weight:500; color:var(--ink); letter-spacing:-.025em; line-height:1.1; }
  .mv-report .sub{ color:var(--muted); font-size:10pt; margin:0; }
  .mv-report .meta{ display:grid; grid-template-columns:repeat(3,1fr); margin:6mm 0 2mm;
    border-top:1px solid var(--line); border-bottom:1px solid var(--line); }
  .mv-report .meta div{ padding:9px 0; }
  .mv-report .meta div + div{ padding-left:14px; border-left:1px solid var(--line); }
  .mv-report .label{ display:block; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin-bottom:2px; }
  .mv-report .val{ color:var(--ink); font-weight:500; }
  .mv-report .person{ margin-top:8mm; break-inside:auto; }
  .mv-report .person + .person{ border-top:2px solid var(--ink); padding-top:6mm; }
  .mv-report .name{ font-size:14pt; font-weight:600; color:var(--ink); letter-spacing:-.015em; }
  .mv-report .role{ color:var(--muted); font-size:9pt; }
  .mv-report .stats{ display:grid; grid-template-columns:repeat(4,1fr); gap:3mm; margin:4mm 0 2mm; }
  .mv-report .stats div{ background:var(--soft); border-radius:3mm; padding:3mm 4mm; }
  .mv-report .num{ font-size:16pt; font-weight:600; color:var(--ink); letter-spacing:-.02em; }
  .mv-report h3{ display:flex; justify-content:space-between; align-items:baseline; gap:4mm; margin:6mm 0 0;
    padding-bottom:2mm; font-size:10.5pt; font-weight:600; color:var(--ink); border-bottom:1px solid var(--ink); break-after:avoid; }
  .mv-report h3 span{ font-size:8.5pt; font-weight:400; color:var(--muted); }
  .mv-report table.rows{ width:100%; border-collapse:collapse; }
  .mv-report .rows th{ text-align:left; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); padding:2.2mm 2mm 1.6mm 0; border-bottom:1px solid var(--line); }
  .mv-report .rows td{ padding:2.4mm 2mm 2.4mm 0; border-bottom:1px solid var(--line); vertical-align:top; color:var(--ink); }
  .mv-report .rows tr{ break-inside:avoid; }
  .mv-report .rows strong{ font-weight:500; }
  .mv-report .rows small{ display:block; color:var(--ink-2); font-size:8.5pt; margin-top:1px; white-space:pre-wrap; }
  .mv-report .muted{ color:var(--muted); }
  .mv-report .pill{ display:inline-block; padding:1px 7px; border-radius:99px; font-size:7.5pt; font-weight:500; background:var(--soft); color:var(--ink-2); white-space:nowrap; }
  .mv-report .pill.task{ background:#E9F7EF; color:#167245; }
  .mv-report .pill.call{ background:#EEF0FD; color:var(--accent); }
  .mv-report .pill.call.ok{ background:var(--accent); color:#fff; }
  .mv-report footer{ break-before:avoid; break-inside:avoid; margin-top:6mm; padding-top:3mm; border-top:1px solid var(--line); display:flex; justify-content:space-between; font-size:8pt; color:var(--muted); }
</style>
<div class="mv-report">
  <header>
    <div class="brand">${LOGO}<div class="wordmark">Muvance Digital</div></div>
    <div class="from">
      <strong>Muvance Digital</strong><br>
      House 22, Road 2A, Nikunja 2<br>
      Khilkhet, Dhaka<br>
      muvance.com<br>
      <span style="color:var(--accent)">Internal</span>
    </div>
  </header>
  <div class="title">${title}</div>
  <p class="sub">${esc(periodText)}</p>
  <div class="meta">
    <div><span class="label">${team ? 'Team' : 'Person'}</span><span class="val">${esc(team ? `${data.people.length} people` : (data.people[0]?.name ?? ''))}</span></div>
    <div><span class="label">Period</span><span class="val">${esc(data.from === data.to ? formatDayTitle(data.from) : `${formatDayTitle(data.from)} – ${formatDayTitle(data.to)}`)}</span></div>
    <div><span class="label">Generated</span><span class="val">${esc(generated)}</span></div>
  </div>
  ${sections || '<p class="muted" style="margin-top:8mm">Nothing recorded in this period.</p>'}
  <footer><span>Muvance Digital · ${esc(title)} · ${esc(periodText)}</span><span>Made by ${esc(by)} in Muvance To-do</span></footer>
</div>`;
}

/**
 * Opens the print dialog with just the report on the page ("Save as PDF" makes the file). It's
 * printed from this page, not a pop-up, so it also works in the Android app.
 */
export function printReport(input: ReportInput) {
  document.getElementById('mv-print')?.remove();
  const holder = document.createElement('div');
  holder.id = 'mv-print';
  holder.innerHTML = `<style>
    @page{ size:A4; margin:14mm 14mm 12mm; }
    @media screen{ #mv-print{ display:none; } }
    @media print{ html,body{ background:#fff !important; } body > *:not(#mv-print){ display:none !important; } }
  </style>${reportHtml(input)}`;
  document.body.appendChild(holder);
  const title = document.title;
  document.title = fileBase(input);
  const done = () => {
    document.title = title;
    holder.remove();
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  void document.fonts.ready.then(() => {
    window.print();
    // Some phones return from print() at once and never send afterprint.
    setTimeout(() => document.title === fileBase(input) && done(), 60_000);
  });
}
