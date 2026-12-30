/**
 * The appointment letter: a multi-page A4 document in the style of the offer letter.
 *
 * The pages, header, footer and numbering come from paged-document.ts.
 * Everything typed into the form is escaped before it lands in the HTML.
 */
import { block, clauses, pagedDocument, strong, type Clause, type Part } from './paged-document';
import { esc, lines, longDate, money0, toNumber } from './templates';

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
  const gross = Math.round(toNumber(d.monthlySalary));
  const payTable = `<table class="pay">
      <thead><tr><th></th><th class="r">Monthly (BDT)</th><th class="r">Yearly (BDT)</th></tr></thead>
      <tbody>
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

  const list: Clause[] = [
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

  return pagedDocument({
    fileName: appointmentFileName(d),
    running: `Letter of Appointment · ${d.employeeName}`,
    referenceNo: d.referenceNo,
    initials: ['Employee'],
    flow: [...opening, clauses(list), closing].join('\n'),
  });
}

export const appointmentFileName = (d: AppointmentData) =>
  `Appointment_Letter_${d.employeeName.trim().replace(/\s+/g, '_') || 'draft'}`;
