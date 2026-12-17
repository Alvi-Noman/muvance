/**
 * The appointment letter: a multi-page A4 document in the style of the offer letter.
 *
 * The letter is written as a list of blocks (a heading, a numbered clause, a bullet…). A small
 * script inside the document lays them out on A4 pages once the fonts have loaded, so the page
 * breaks are the same in the preview and in the PDF. Headings stay with the block after them,
 * and every page gets the running header, the page number and a box for the employee's initials.
 * Everything typed into the form is escaped before it lands in the HTML.
 */
import { LOGO_POLYGONS, esc, lines, longDate, money0, toNumber } from './templates';

export type AppointmentData = {
  employeeName: string;
  employeeFirstName: string;
  employeeId: string;
  employeeAddress: string; // one line per address line
  designation: string;
  department: string;
  employmentType: string;
  reportsTo: string;
  joiningDate: string; // yyyy-mm-dd
  placeOfWork: string;
  issueDate: string; // yyyy-mm-dd
  referenceNo: string;
  returnByDate: string; // yyyy-mm-dd
  monthlySalary: string;
  basicPercent: string;
  houseRentPercent: string;
  medicalPercent: string;
  conveyancePercent: string;
  festivalBonus: string;
  providentFund: string;
  otherBenefits: string; // one per line
  workingDays: string;
  officeHours: string;
  probation: string;
  casualLeave: string;
  sickLeave: string;
  annualLeave: string;
  festivalHolidays: string;
  probationNotice: string;
  noticePeriod: string;
  nonSolicitMonths: string;
  responsibilities: string; // one per line
  joiningDocuments: string; // one per line
  additionalTerms: string; // one per line
};

/* ------------------------------------------------------------------ */
/* Salary breakdown                                                    */
/* ------------------------------------------------------------------ */

export type SalaryPart = { label: string; percent: number; amount: number };

const SALARY_PARTS = [
  ['Basic salary', 'basicPercent'],
  ['House rent allowance', 'houseRentPercent'],
  ['Medical allowance', 'medicalPercent'],
  ['Conveyance allowance', 'conveyancePercent'],
] as const;

export const percentTotal = (d: AppointmentData) =>
  SALARY_PARTS.reduce((sum, [, key]) => sum + toNumber(d[key]), 0);

/** The gross salary split by the percentages, in whole taka that add up to the gross. */
export function salaryParts(d: AppointmentData): SalaryPart[] {
  const gross = Math.round(toNumber(d.monthlySalary));
  const parts = SALARY_PARTS.map(([label, key]) => ({ label, percent: toNumber(d[key]) })).filter(
    (p) => p.percent > 0,
  );
  const exact = Math.abs(percentTotal(d) - 100) < 0.001;
  let used = 0;
  return parts.map((p, i) => {
    // The last part takes the rounding, so the parts always add up to the gross.
    const amount =
      exact && i === parts.length - 1 ? gross - used : Math.round((gross * p.percent) / 100);
    used += amount;
    return { ...p, amount };
  });
}

/* ------------------------------------------------------------------ */
/* Blocks                                                              */
/* ------------------------------------------------------------------ */

const strong = (s: string) => `<strong>${s}</strong>`;
const block = (html: string, cls = '') => `<div class="blk ${cls}">${html}</div>`;

/** A numbered clause: its heading, then numbered sub-clauses with optional bullets under them. */
type Part = string | { bullets: string[] } | { raw: string };

function clauses(list: { title: string; parts: Part[] }[]) {
  return list
    .map(({ title, parts }, i) => {
      const n = i + 1;
      let sub = 0;
      const body = parts.map((part, j) => {
        if (typeof part === 'string') {
          sub += 1;
          // A sentence that introduces a list stays on the page with the list's first item.
          const next = parts[j + 1];
          const keep = next && typeof next === 'object' && 'bullets' in next ? 'keep' : '';
          return block(`<span class="num">${n}.${sub}</span><div>${part}</div>`, `sub ${keep}`);
        }
        if ('raw' in part) return block(part.raw, 'raw');
        return part.bullets
          .map((b) => block(`<span></span><span class="dot"></span><div>${b}</div>`, 'bullet'))
          .join('\n');
      });
      return [block(`<span class="num">${n}</span>${esc(title)}`, 'clause keep'), ...body].join(
        '\n',
      );
    })
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* The letter                                                          */
/* ------------------------------------------------------------------ */

export function renderAppointment(d: AppointmentData, signatureUrl: string) {
  const name = esc(d.employeeName);
  const designation = esc(d.designation);
  const department = esc(d.department.trim());
  const joining = longDate(d.joiningDate);
  const filled = (s: string) => s.trim().length > 0;

  /* Page 1: title, who it's for, the opening. */
  const address = lines(d.employeeAddress).map(esc).join('<br>');
  const meta = [
    `<div><span class="label">Issued to</span><span class="val">${name}</span>${
      address ? `<span class="addr">${address}</span>` : ''
    }</div>`,
    filled(d.employeeId)
      ? `<div><span class="label">Employee ID</span><span class="val">${esc(d.employeeId)}</span></div>`
      : '',
    `<div><span class="label">Date of issue</span><span class="val">${longDate(d.issueDate)}</span></div>`,
    `<div><span class="label">Reference</span><span class="val">${esc(d.referenceNo)}</span></div>`,
  ].filter(Boolean);

  const opening = [
    block(
      `<div class="title">Letter of Appointment</div><p class="subtitle">${designation}${
        department ? ` · ${department}` : ''
      }</p>`,
    ),
    block(
      `<div class="meta" style="grid-template-columns:${meta.length === 4 ? '1.5fr 1fr 1fr 1fr' : '1.6fr 1fr 1fr'}">${meta.join('')}</div>`,
    ),
    block(`Dear ${esc(d.employeeFirstName)},`, 'greet'),
    block(
      `We are pleased to appoint you as ${strong(designation)}${
        department ? ` in the ${strong(department)} team` : ''
      } at Muvance Digital, with effect from ${strong(joining)}. This letter sets out the terms and conditions of your employment. Please read it carefully and sign the last page to confirm that you accept them.`,
      'para',
    ),
  ];

  /* 1. Appointment */
  const summary = [
    ['Position', d.designation],
    ['Department', d.department],
    ['Employee ID', d.employeeId],
    ['Employment type', d.employmentType],
    ['Reports to', d.reportsTo],
    ['Date of joining', joining],
    ['Place of work', d.placeOfWork],
  ]
    .filter(([, value]) => filled(value ?? ''))
    .map(([label, value]) => `<tr><td>${label}</td><td>${esc(value ?? '')}</td></tr>`)
    .join('');

  /* 2. Remuneration */
  const parts = salaryParts(d);
  const gross = Math.round(toNumber(d.monthlySalary));
  const payRows = parts
    .map(
      (p) =>
        `<tr><td>${p.label}<small>${money0.format(p.percent)}% of gross</small></td><td class="r">${money0.format(p.amount)}</td><td class="r">${money0.format(p.amount * 12)}</td></tr>`,
    )
    .join('');
  const payTable = `<table class="pay">
      <thead><tr><th>Component</th><th class="r">Monthly (BDT)</th><th class="r">Yearly (BDT)</th></tr></thead>
      <tbody>${payRows}
        <tr class="total"><td>Gross salary</td><td class="r">${money0.format(gross)}</td><td class="r">${money0.format(gross * 12)}</td></tr>
      </tbody>
    </table>`;

  /* 3. Bonus and benefits */
  const benefits: Part[] = [];
  if (filled(d.festivalBonus))
    benefits.push(`${strong('Festival bonus.')} ${esc(d.festivalBonus)}`);
  if (filled(d.providentFund))
    benefits.push(`${strong('Provident fund.')} ${esc(d.providentFund)}`);
  const others = lines(d.otherBenefits).map(esc);
  if (others.length) benefits.push('You will also receive:', { bullets: others });
  benefits.push(
    'Bonuses and benefits not set out in this letter are at the discretion of the company and may change with company policy.',
  );

  /* 6. Leave */
  const leave = [
    filled(d.casualLeave) && `${strong('Casual leave:')} ${esc(d.casualLeave)}`,
    filled(d.sickLeave) && `${strong('Sick leave:')} ${esc(d.sickLeave)}`,
    filled(d.annualLeave) && `${strong('Annual (earned) leave:')} ${esc(d.annualLeave)}`,
    filled(d.festivalHolidays) && `${strong('Festival holidays:')} ${esc(d.festivalHolidays)}`,
    `${strong('Maternity leave:')} as set out in the Bangladesh Labour Act, 2006, for eligible employees`,
  ].filter((x): x is string => !!x);

  const responsibilities = lines(d.responsibilities).map(esc);
  const documents = lines(d.joiningDocuments).map(esc);
  const extra = lines(d.additionalTerms).map(esc);
  const months = toNumber(d.nonSolicitMonths);

  const list: { title: string; parts: Part[] }[] = [
    {
      title: 'Appointment',
      parts: [
        { raw: `<table class="summary">${summary}</table>` },
        `Your appointment takes effect from ${strong(joining)}. You are employed on a ${esc(
          d.employmentType.trim().toLowerCase() || 'full-time',
        )} basis${filled(d.reportsTo) ? ` and will report to the ${esc(d.reportsTo)}` : ''}, or to anyone else the company names.`,
        'The company may change your duties, team, reporting line or place of work within Bangladesh to suit the needs of the business, in keeping with your role and experience.',
      ],
    },
    {
      title: 'Remuneration',
      parts: [
        { raw: payTable },
        'Your salary is paid monthly into your bank account, no later than the seventh working day of the following month.',
        'Income tax is deducted at source as required by law. You are responsible for filing your own tax return.',
        'Your salary is reviewed once a year, based on your performance and the results of the company. An increase is not guaranteed.',
        'Your salary is confidential. Please do not discuss it with colleagues or anyone outside the company.',
      ],
    },
    { title: 'Bonus and benefits', parts: benefits },
    {
      title: 'Probation and confirmation',
      parts: [
        `You will be on probation for ${esc(d.probation)}. During this period your performance, attendance and conduct will be reviewed.`,
        'The company may extend your probation once, by up to three months, and will tell you in writing if it does.',
        'When you complete your probation successfully, your employment will be confirmed in writing. Until then you remain on probation.',
      ],
    },
    {
      title: 'Working hours',
      parts: [
        `Your working days are ${esc(d.workingDays)}, and office hours are ${esc(d.officeHours)}.`,
        'Client campaigns sometimes need attention outside office hours, such as on launch days. When they do, the company will arrange it with you in line with company policy.',
        'You are expected to be punctual, to record your attendance as the company asks, and to inform your manager in advance if you will be late or absent.',
      ],
    },
    {
      title: 'Leave and holidays',
      parts: [
        'You are entitled to the following paid leave in each calendar year:',
        { bullets: leave },
        'Leave must be applied for and approved in advance, except in an emergency. Leave not taken lapses at the end of the year unless the law or company policy says otherwise.',
      ],
    },
    {
      title: 'Duties',
      parts: [
        responsibilities.length
          ? 'Your main responsibilities are:'
          : 'Your duties are those of your position, as explained to you by your manager.',
        ...(responsibilities.length ? [{ bullets: responsibilities }] : []),
        'You will also carry out any other reasonable duties the company assigns to you, and you will work to the best of your ability in the interests of the company and its clients.',
      ],
    },
    {
      title: 'Full-time commitment',
      parts: [
        'While you work for Muvance Digital, you may not take up other employment, freelance work or your own business, paid or unpaid, without the written permission of the company. This applies in particular to work for clients or competitors of the company.',
      ],
    },
    {
      title: 'Confidentiality',
      parts: [
        "You will keep confidential all information about the company and its clients that you learn through your work. This includes client names and contacts, ad accounts, campaign results, sales figures, strategies, pricing, creatives, and the company's internal tools and processes.",
        'You may use this information only to do your job. You may not share it, copy it to personal devices or accounts, or post it on social media, including client results and screenshots, without written permission.',
        'This obligation continues after your employment ends.',
      ],
    },
    {
      title: 'Ownership of work',
      parts: [
        'Everything you create in the course of your employment belongs to Muvance Digital or to its clients, as the company has agreed with them. This includes ad creatives, copy, scripts, video, designs, audiences, reports, strategies and code.',
        'You will not use this work for yourself or for anyone else, during or after your employment, and you will sign any document the company reasonably needs to confirm its ownership.',
      ],
    },
    {
      title: 'Client accounts, systems and property',
      parts: [
        "You will be given access to client ad accounts, Business Managers, pages, stores and the company's tools. You may use this access only for your work. Do not share passwords or give access to anyone else, and do not make changes the client or your manager has not agreed.",
        'Company devices, accounts and work tools may be monitored for security and to understand how work time is spent, including through the Muvance work apps. Please do not keep personal information on them.',
        'Any equipment, documents or access given to you remain company property and must be returned or handed over when your employment ends.',
      ],
    },
    ...(months > 0
      ? [
          {
            title: 'Clients and colleagues after you leave',
            parts: [
              `For ${money0.format(months)} months after your employment ends, you will not, directly or through anyone else, offer services to or work for any client of Muvance Digital that you dealt with in your last year of employment, or encourage such a client to move its business away from the company.`,
              `For the same ${money0.format(months)} months, you will not encourage any employee of Muvance Digital to leave the company.`,
            ],
          },
        ]
      : []),
    {
      title: 'Conduct',
      parts: [
        'You will follow the rules, policies and code of conduct of the company as they are updated from time to time, and treat colleagues and clients with respect.',
        'Misconduct, as defined in the Bangladesh Labour Act, 2006 and company policy, may lead to disciplinary action, including dismissal, after due process.',
      ],
    },
    {
      title: 'Notice and leaving',
      parts: [
        `During probation, either you or the company may end your employment by giving written notice of ${esc(d.probationNotice)}.`,
        `After confirmation, either you or the company may end your employment by giving written notice of ${esc(d.noticePeriod)}. The company may pay salary for the notice period instead of asking you to work it. If you leave without serving your notice, salary for the unserved period may be deducted from your final settlement.`,
        'Before you leave you will hand over your work, client accounts and passwords, and return all company property. Your final settlement will be paid after clearance, within 30 working days of your last day.',
      ],
    },
    ...(documents.length
      ? [
          {
            title: 'Documents on joining',
            parts: [
              'Please bring the following on your first day:',
              { bullets: documents },
              'Your appointment depends on the information and documents you have given being correct.',
            ],
          },
        ]
      : []),
    ...(extra.length ? [{ title: 'Additional terms', parts: extra }] : []),
    {
      title: 'General',
      parts: [
        'This letter, together with the policies of the company as updated from time to time, sets out the terms of your employment. It replaces any earlier offer, letter or discussion about them. Any change to these terms will be made in writing.',
        'This letter is governed by the laws of Bangladesh.',
      ],
    },
  ];

  const closing = block(
    `<p>We are delighted to welcome you to Muvance Digital and wish you every success with us.</p>
    <p>Please sign this page and return a copy of the full letter${
      filled(d.returnByDate) ? ` by ${strong(longDate(d.returnByDate))}` : ''
    }. Keep the other copy for your records.</p>
    <div class="accept-h">Acceptance</div>
    <p class="declare">I, ${strong(name)}, have read and understood the terms and conditions of this letter, and I accept my appointment as ${strong(designation)} on these terms.</p>
    <div class="sign">
      <div>
        <div class="who">For Muvance Digital</div>
        <div class="sigbox"><img class="sigimg" alt="Signature of Alvi Noman" src="${esc(signatureUrl)}"></div>
        <div class="signame">Alvi Noman</div>
        <div class="sigmeta">Chief Executive Officer</div>
      </div>
      <div>
        <div class="who">Employee</div>
        <div class="sigbox"></div>
        <div class="signame">${name}</div>
        <div class="sigmeta">Date: ____ / ____ / ________</div>
      </div>
    </div>`,
    'closing',
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(appointmentFileName(d))}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root{ --ink:#171721; --ink-2:#4A4A5A; --muted:#80808F; --line:#E7E7EE; --soft:#F6F6F9; --accent:#5266EB; }
  @page{ size:A4; margin:0; }
  *{ box-sizing:border-box; }
  html,body{ margin:0; background:#fff; }
  body{ font-family:"Inter",-apple-system,"Segoe UI",Helvetica,Arial,sans-serif; color:var(--ink-2);
        font-size:9.6pt; line-height:1.55; -webkit-font-smoothing:antialiased; font-feature-settings:"ss01","cv11"; }
  strong{ color:var(--ink); font-weight:500; }
  @media screen{ html,body{ background:#DCDCE3; } .page + .page{ margin-top:16px; } }

  .page{ width:210mm; height:296mm; overflow:hidden; background:#fff; padding:12mm 15mm 9mm;
         display:flex; flex-direction:column; break-after:page; }
  .page.last{ break-after:auto; }
  .content{ flex:1 1 auto; min-height:0; overflow:hidden; display:flow-root; padding-top:5mm; }
  #flow{ position:absolute; left:-9999px; width:180mm; visibility:hidden; }

  /* Letterhead on page 1, a short running header after. */
  .letterhead{ display:flex; justify-content:space-between; align-items:flex-start; padding-bottom:5mm; border-bottom:1px solid var(--line); }
  .brand{ display:flex; align-items:center; gap:10px; }
  .brand .logo{ height:22px; width:auto; display:block; }
  .wordmark{ font-weight:600; font-size:15px; color:var(--ink); letter-spacing:-.01em; }
  .from{ text-align:right; font-size:8.5pt; color:var(--muted); line-height:1.55; }
  .from strong{ color:var(--ink); }
  .running{ display:flex; justify-content:space-between; align-items:center; padding-bottom:3mm; border-bottom:1px solid var(--line); font-size:8pt; color:var(--muted); }
  .running .brand{ gap:7px; }
  .running .logo{ height:13px; }
  .running .wordmark{ font-size:10.5px; }

  .foot{ display:flex; justify-content:space-between; align-items:flex-end; gap:6mm; padding-top:3mm; border-top:1px solid var(--line); font-size:7.8pt; color:var(--muted); }
  .foot .right{ display:flex; gap:7mm; align-items:flex-end; white-space:nowrap; }
  .initials{ display:flex; align-items:flex-end; gap:2mm; }
  .initials i{ display:inline-block; width:18mm; border-bottom:1px solid var(--ink-2); }
  .pno{ color:var(--ink); }

  /* Blocks */
  .blk{ margin-top:2.2mm; }
  .content > .blk:first-child{ margin-top:0; }
  .title{ font-size:24pt; font-weight:500; color:var(--ink); letter-spacing:-.025em; line-height:1.1; margin-top:2mm; }
  .subtitle{ color:var(--muted); font-size:10pt; margin:1mm 0 0; }
  .meta{ display:grid; margin-top:3mm; border-top:1px solid var(--line); border-bottom:1px solid var(--line); }
  .meta > div{ padding:9px 0; }
  .meta > div + div{ padding-left:14px; border-left:1px solid var(--line); }
  .label{ display:block; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin-bottom:2px; }
  .val{ color:var(--ink); font-weight:500; }
  .addr{ display:block; font-size:8.5pt; color:var(--muted); margin-top:2px; line-height:1.45; }
  .greet{ margin-top:5mm; color:var(--ink); }
  .para{ margin-top:2.5mm; }

  .clause{ display:flex; align-items:baseline; margin-top:5.5mm; color:var(--ink); font-weight:600; font-size:10.5pt; letter-spacing:-.005em; }
  .clause .num{ width:8mm; flex:none; color:var(--accent); font-weight:600; }
  .content > .clause:first-child{ margin-top:0; }
  .sub{ display:grid; grid-template-columns:8mm 1fr; }
  .sub .num{ color:var(--muted); font-size:8.5pt; padding-top:.6pt; font-feature-settings:"tnum"; }
  .bullet{ display:grid; grid-template-columns:8mm 5mm 1fr; margin-top:1.2mm; }
  .dot{ width:4.5px; height:4.5px; border-radius:50%; background:var(--accent); margin-top:6.2px; }
  .raw{ padding-left:8mm; }

  table{ width:100%; border-collapse:collapse; }
  .summary td{ padding:4.5px 0; border-bottom:1px solid var(--line); vertical-align:top; }
  .summary tr:first-child td{ border-top:1px solid var(--line); }
  .summary td:first-child{ width:34%; color:var(--muted); }
  .summary td:last-child{ color:var(--ink); }
  .pay th{ text-align:left; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); padding:0 0 5px; border-bottom:1px solid var(--line); }
  .pay td{ padding:5px 0; border-bottom:1px solid var(--line); color:var(--ink); font-feature-settings:"tnum"; }
  .pay td small{ color:var(--muted); font-size:8pt; margin-left:6px; }
  .pay .r{ text-align:right; }
  .pay tr.total td{ border-bottom:none; padding-top:8px; font-weight:600; font-size:11pt; letter-spacing:-.01em; }

  .closing{ margin-top:6mm; }
  .closing p{ margin:0 0 2.5mm; }
  .accept-h{ margin-top:7mm; padding-top:4mm; border-top:1px solid var(--line); font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--accent); }
  .declare{ margin-top:2mm !important; color:var(--ink); }
  .sign{ display:grid; grid-template-columns:1fr 1fr; gap:14mm; margin-top:7mm; }
  .who{ font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); }
  .sigbox{ position:relative; height:24mm; border-bottom:1px solid var(--ink); margin-bottom:6px; }
  .sigimg{ position:absolute; bottom:-3mm; height:26mm; left:-2mm; width:auto; }
  .signame{ color:var(--ink); font-weight:500; }
  .sigmeta{ font-size:8.5pt; color:var(--muted); }
</style>
</head>
<body>
<div id="flow">
${opening.join('\n')}
${clauses(list)}
${closing}
</div>

<template id="page-template">
  <div class="page">
    <header class="letterhead">
      <div class="brand"><svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 46" fill="#111111">${LOGO_POLYGONS}</svg><div class="wordmark">Muvance Digital</div></div>
      <div class="from"><strong>Muvance Digital</strong><br>House 22, Road 2A, Nikunja 2<br>Khilkhet, Dhaka<br>muvance.com<br><span style="color:var(--accent)">Private &amp; Confidential</span></div>
    </header>
    <header class="running">
      <div class="brand"><svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 46" fill="#111111">${LOGO_POLYGONS}</svg><div class="wordmark">Muvance Digital</div></div>
      <div>Letter of Appointment · ${name}</div>
    </header>
    <div class="content"></div>
    <footer class="foot">
      <span>Ref. ${esc(d.referenceNo)} · Private &amp; Confidential</span>
      <span class="right"><span class="initials">Employee initials <i></i></span><span class="pno"></span></span>
    </footer>
  </div>
</template>

<script>
  // Lays the blocks out on A4 pages. print.ts and the preview wait for this before printing.
  window.documentReady = (async function () {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map(function (img) {
      return img.complete ? null : img.decode().catch(function () {});
    }));
    var flow = document.getElementById('flow');
    var template = document.getElementById('page-template');
    var blocks = Array.from(flow.children);
    var pages = [];
    function newPage() {
      var page = template.content.firstElementChild.cloneNode(true);
      page.querySelector(pages.length ? '.letterhead' : '.running').remove();
      document.body.insertBefore(page, flow);
      pages.push(page);
      return page.querySelector('.content');
    }
    var box = newPage();
    blocks.forEach(function (blk) {
      box.appendChild(blk);
      if (box.scrollHeight <= box.clientHeight || box.children.length === 1) return;
      // Doesn't fit: start a new page, taking along headings that would be left at the bottom.
      var moving = [blk];
      var prev = blk.previousElementSibling;
      while (prev && prev.classList.contains('keep') && box.children.length > moving.length + 1) {
        moving.unshift(prev);
        prev = prev.previousElementSibling;
      }
      box = newPage();
      moving.forEach(function (m) { box.appendChild(m); });
    });
    flow.remove();
    pages.forEach(function (page, i) {
      page.querySelector('.pno').textContent = 'Page ' + (i + 1) + ' of ' + pages.length;
    });
    var last = pages[pages.length - 1];
    last.classList.add('last');
    // The last page is the one the employee signs in full.
    last.querySelector('.initials').remove();
  })();
</script>
</body>
</html>`;
}

export const appointmentFileName = (d: AppointmentData) =>
  `Appointment_Letter_${d.employeeName.trim().replace(/\s+/g, '_') || 'draft'}`;
