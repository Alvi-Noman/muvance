import {
  calculateRoas,
  callOutcomeLabels,
  followUpChannelLabels,
  leadStageLabels,
  leadTrackLabels,
  meetingStatusLabels,
  meetingTypeLabels,
  partnerStatusLabels,
  salesChannelLabels,
  type LeadDetailDto,
} from '@muvance/shared';

/**
 * The client brief: everything learned about a lead's business on the calls, as a printable A4
 * document in the company style (the invoice and offer letter): Inter, the Muvance mark, the
 * same inks and lines. The answer tables follow a classic briefing document: a dark label cell
 * and a white answer cell. Unanswered questions are left out. The offer's team notes are
 * internal and never printed.
 */

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const multiline = (s: string) => esc(s.trim()).replace(/\n/g, '<br>');

// Bangladeshi grouping (lakh/crore), as everywhere else in Admin.
const taka = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const money = (n: number | null) => (n == null ? '' : `BDT ${taka.format(n)}`);

const longDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const dateTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const fmtDate = (iso: string | null) => (iso ? longDate.format(new Date(iso)) : '');
const fmtDateTime = (iso: string) => dateTime.format(new Date(iso));

const LOGO_POLYGONS =
  '<polygon points="11.3,17.0 30.9,17.0 19.6,45.9 0.0,45.9"/><polygon points="39.5,17.0 59.1,17.0 47.8,45.9 28.2,45.9"/><polygon points="74.8,0.0 94.4,0.0 76.2,45.9 56.6,45.9"/>';

type Row = [label: string, value: string, opts?: { html?: boolean }];

/** A label / answer table; rows with no answer are dropped, and so is an empty table. */
function table(title: string, rows: Row[], intro = '') {
  const filled = rows.filter(([, v]) => v.trim());
  if (!filled.length) return '';
  return `
  <section>
    <h2>${esc(title)}</h2>
    ${intro ? `<p class="intro">${esc(intro)}</p>` : ''}
    <table class="brief">
      <tbody>${filled
        .map(
          ([label, value, opts]) => `
        <tr><th>${esc(label)}</th><td>${opts?.html ? value : multiline(value)}</td></tr>`,
        )
        .join('')}
      </tbody>
    </table>
  </section>`;
}

export const briefFileName = ({ lead }: LeadDetailDto) =>
  `Client_Brief_${(lead.businessName || lead.name).trim().replace(/[^\p{L}\p{N}]+/gu, '_')}`;

export function renderBrief(detail: LeadDetailDto, preparedBy: string) {
  const { lead, meetings, activities, followUps } = detail;
  const d = lead.discovery;
  const client = lead.businessName || lead.name;
  const roas = calculateRoas(d.monthlyAdSpend, d.deliveredSales);
  const reference = `MV-BR-${lead.id.slice(-6).toUpperCase()}`;

  const goal =
    d.targetRevenue != null
      ? `${money(d.targetRevenue)} a month${d.targetMonths ? ` within ${d.targetMonths} months` : ''}${
          d.monthlyRevenue && d.monthlyRevenue > 0
            ? ` (${Number((d.targetRevenue / d.monthlyRevenue).toFixed(1))}× today)`
            : ''
        }`
      : '';
  const adSpend =
    d.monthlyAdSpend != null
      ? `${money(d.monthlyAdSpend)}${
          d.monthlyRevenue && d.monthlyRevenue > 0
            ? ` (${Math.round((d.monthlyAdSpend / d.monthlyRevenue) * 100)}% of revenue)`
            : ''
        }`
      : '';

  const products = d.products.filter((p) => p.name.trim() || p.sellingPrice != null);
  const productsHtml = products.length
    ? `
  <section>
    <h2>Products</h2>
    <table class="grid">
      <thead><tr><th>Product</th><th class="r">Purchase price</th><th class="r">Selling price</th><th class="r">Margin</th></tr></thead>
      <tbody>${products
        .map((p) => {
          const margin =
            p.purchasePrice != null && p.sellingPrice != null && p.sellingPrice > 0
              ? `${money(p.sellingPrice - p.purchasePrice)} · ${Math.round(((p.sellingPrice - p.purchasePrice) / p.sellingPrice) * 100)}%`
              : '';
          return `
        <tr><td>${esc(p.name || '—')}</td><td class="r">${money(p.purchasePrice)}</td><td class="r">${money(p.sellingPrice)}</td><td class="r">${margin}</td></tr>`;
        })
        .join('')}
      </tbody>
    </table>
  </section>`
    : '';

  // What was said on each call, and the notes: the newest 20, oldest first.
  const log = activities
    .filter((a) => a.type === 'call' || a.type === 'note')
    .slice(0, 20)
    .reverse();
  const logHtml = log.length
    ? `
  <section>
    <h2>Call log &amp; notes</h2>
    <table class="grid log">
      <thead><tr><th style="width:24%">When</th><th style="width:16%">Type</th><th>What happened</th></tr></thead>
      <tbody>${log
        .map(
          (a) => `
        <tr><td>${esc(fmtDateTime(a.createdAt))}<small>${esc(a.actor?.name ?? 'Website')}</small></td><td>${
          a.type === 'call'
            ? `Call${a.meta.outcome ? `<small>${esc(callOutcomeLabels[a.meta.outcome as keyof typeof callOutcomeLabels] ?? '')}</small>` : ''}`
            : 'Note'
        }</td><td>${multiline(a.body)}</td></tr>`,
        )
        .join('')}
      </tbody>
    </table>
  </section>`
    : '';

  const nextMeeting = meetings
    .filter((m) => m.status === 'scheduled' && new Date(m.startsAt) > new Date())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const openFollowUp = followUps.find((f) => f.status === 'open');
  const pastMeetings = meetings
    .filter((m) => m.status !== 'scheduled')
    .map(
      (m) =>
        `${meetingTypeLabels[m.type]}: ${meetingStatusLabels[m.status]} (${fmtDate(m.startsAt)})`,
    )
    .join('\n');

  const sections = [
    table('Client', [
      ['Client name', client],
      ['Client contact', lead.businessName ? lead.name : ''],
      ['Phone', lead.phone],
      ['Website / page', lead.website],
      ['Type of business', d.businessType],
      ['Where they sell', d.channels.map((c) => salesChannelLabels[c]).join(', ')],
      ['Track', lead.track ? leadTrackLabels[lead.track] : ''],
      ['Stage', leadStageLabels[lead.stage]],
      ['Account owner', lead.assignee?.name ?? ''],
      ['First contact', fmtDate(lead.createdAt)],
    ]),
    table('Numbers', [
      ['Current monthly revenue', money(d.monthlyRevenue)],
      ['Revenue goal', goal],
      ['Ad spend, last 30 days', adSpend],
      ['Delivered sales, last 30 days', money(d.deliveredSales)],
      ['ROAS', roas == null ? '' : `${roas.toFixed(2)}×`],
      ['Average order value', money(d.averageOrderValue)],
      [
        'Return parcels',
        d.returnsPerTen == null ? '' : `${d.returnsPerTen} out of 10 (${d.returnsPerTen * 10}%)`,
      ],
      ['Monthly sales (as told on booking)', lead.monthlySales],
    ]),
    table(
      'Discovery answers',
      [
        ['Who runs their ads', d.adsRunBy],
        ['Alone or with a partner', d.partnerStatus ? partnerStatusLabels[d.partnerStatus] : ''],
        ['Why they want an agency', d.whyAgency],
        ['Product discussion', d.productNotes],
        ['Their message when booking', lead.message],
      ],
      'In their own words, as noted on the discovery call.',
    ),
    productsHtml,
    table('Test campaign', [
      [
        'Ad account access',
        lead.trial.adAccess
          ? `Given${lead.trial.adAccessAt ? ` on ${fmtDate(lead.trial.adAccessAt)}` : ''}`
          : lead.trial.startDate || lead.trial.results
            ? 'Not yet'
            : '',
      ],
      ['Started', fmtDate(lead.trial.startDate)],
      ['Runs for', lead.trial.days ? `${lead.trial.days} days` : ''],
      ['Test budget', money(lead.trial.budget)],
      ['What the test showed', lead.trial.results],
    ]),
    table('Proposed terms', [
      [
        'Monthly sales target',
        lead.offer.salesTarget != null ? `${money(lead.offer.salesTarget)} a month` : '',
      ],
      [
        'Muvance share of sales',
        lead.offer.commissionPercent != null ? `${lead.offer.commissionPercent}%` : '',
      ],
    ]),
    d.notes.trim()
      ? `
  <section>
    <h2>Notes from the call</h2>
    <div class="notes">${multiline(d.notes)}</div>
  </section>`
      : '',
    logHtml,
    table('Next steps', [
      [
        'Next meeting',
        nextMeeting
          ? `${meetingTypeLabels[nextMeeting.type]}, ${fmtDateTime(nextMeeting.startsAt)}`
          : '',
      ],
      [
        'Next follow-up',
        openFollowUp
          ? `${followUpChannelLabels[openFollowUp.channel]}, ${fmtDateTime(openFollowUp.dueAt)}${openFollowUp.note ? `: ${openFollowUp.note}` : ''}`
          : '',
      ],
      ['Past meetings', pastMeetings],
    ]),
  ].join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(briefFileName(detail))}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root{ --ink:#171721; --ink-2:#4A4A5A; --muted:#80808F; --line:#E7E7EE; --soft:#F6F6F9; --tile:#1C1C2B; --accent:#5266EB; }
  @page{ size:A4; margin:16mm 16mm 14mm; }
  *{ box-sizing:border-box; }
  html,body{ margin:0; background:#fff; }
  body{ font-family:"Inter",-apple-system,"Segoe UI",Helvetica,Arial,sans-serif; color:var(--ink-2);
        font-size:9.8pt; line-height:1.5; -webkit-font-smoothing:antialiased; font-feature-settings:"ss01","cv11","tnum";
        -webkit-print-color-adjust:exact; print-color-adjust:exact; }

  header{ display:flex; justify-content:space-between; align-items:flex-start; }
  .brand{ display:flex; align-items:center; gap:10px; }
  .logo{ height:22px; width:auto; display:block; }
  .wordmark{ font-weight:600; font-size:15px; color:var(--ink); letter-spacing:-.01em; }
  .from{ text-align:right; font-size:8.5pt; color:var(--muted); line-height:1.55; }
  .from strong{ color:var(--ink); font-weight:500; }

  .title{ margin:8mm 0 1.5mm; font-size:26pt; font-weight:500; color:var(--ink); letter-spacing:-.03em; line-height:1.05; }
  .sub{ color:var(--ink-2); font-size:10pt; margin:0; max-width:150mm; }

  .meta{ display:grid; grid-template-columns:repeat(4,1fr); margin:6mm 0 2mm;
         border-top:1px solid var(--line); border-bottom:1px solid var(--line); }
  .meta div{ padding:9px 0; }
  .meta div + div{ padding-left:14px; border-left:1px solid var(--line); }
  .label{ display:block; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin-bottom:2px; }
  .val{ color:var(--ink); font-weight:500; }

  section{ margin-top:7mm; }
  h2{ margin:0 0 2.5mm; font-size:13pt; font-weight:600; color:var(--ink); letter-spacing:-.015em; break-after:avoid; }
  .intro{ margin:-1mm 0 2.5mm; color:var(--muted); font-size:9pt; }

  table{ width:100%; border-collapse:collapse; }
  table.brief{ border:1px solid var(--tile); }
  .brief tr{ break-inside:avoid; }
  .brief th{ width:34%; text-align:left; vertical-align:top; font-weight:500; color:#fff; background:var(--tile);
             padding:2.6mm 3.5mm; border-bottom:1px solid #34344A; }
  .brief td{ vertical-align:top; color:var(--ink); background:#fff; padding:2.6mm 3.5mm; border-bottom:1px solid var(--line); }
  .brief tr:last-child th{ border-bottom:none; } .brief tr:last-child td{ border-bottom:none; }

  table.grid th{ text-align:left; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em;
                 color:#fff; background:var(--tile); padding:2.2mm 3mm; }
  table.grid td{ padding:2.4mm 3mm; border-bottom:1px solid var(--line); vertical-align:top; color:var(--ink); }
  table.grid tr{ break-inside:avoid; }
  table.grid .r{ text-align:right; }
  table.grid small{ display:block; color:var(--muted); font-size:8pt; }

  .notes{ border:1px solid var(--line); border-left:3px solid var(--accent); background:var(--soft);
          padding:3.5mm 4mm; color:var(--ink); white-space:normal; }

  footer{ margin-top:10mm; padding-top:3mm; border-top:1px solid var(--line);
          display:flex; justify-content:space-between; font-size:8pt; color:var(--muted); }
</style>
</head>
<body>
  <header>
    <div class="brand">
      <svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 46" fill="#111111">${LOGO_POLYGONS}</svg>
      <div class="wordmark">Muvance Digital</div>
    </div>
    <div class="from">
      <strong>Muvance Digital</strong><br>
      House 22, Road 2A, Nikunja 2<br>
      Khilkhet, Dhaka<br>
      muvance.com<br>
      <span style="color:var(--accent)">Private &amp; Confidential</span>
    </div>
  </header>

  <div class="title">Client Brief</div>
  <p class="sub">Everything we learned about ${esc(client)}'s business on our calls: their answers, numbers and notes, to plan the campaign from.</p>

  <div class="meta">
    <div><span class="label">Client</span><span class="val">${esc(client)}</span></div>
    <div><span class="label">Prepared by</span><span class="val">${esc(lead.assignee?.name ?? preparedBy)}</span></div>
    <div><span class="label">Date</span><span class="val">${esc(longDate.format(new Date()))}</span></div>
    <div><span class="label">Reference</span><span class="val">${reference}</span></div>
  </div>

  ${sections}

  <footer>
    <span>Muvance Digital · Client Brief · ${esc(client)}</span>
    <span>${reference}</span>
  </footer>
</body>
</html>`;
}
