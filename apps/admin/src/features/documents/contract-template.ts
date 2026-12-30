/**
 * The client contract (service agreement): a multi-page A4 document in the style of the
 * appointment letter. Page 1 has the parties and the key terms; the numbered clauses follow, and
 * the last page is for signatures. The pages themselves come from paged-document.ts.
 * Everything typed into the form is escaped before it lands in the HTML.
 */
import { block, clauses, pagedDocument, strong, type Clause, type Part } from './paged-document';
import { esc, lines, longDate, money0, toNumber } from './templates';

export const feeModels = ['commission', 'fixed', 'fixed_commission', 'project'] as const;
export type FeeModel = (typeof feeModels)[number];

export const feeModelLabels: Record<FeeModel, string> = {
  commission: 'Share of delivered sales',
  fixed: 'Fixed monthly fee',
  fixed_commission: 'Fixed monthly fee + share of delivered sales',
  project: 'One-off project fee',
};

export type ContractData = {
  agreementNo: string;
  agreementDate: string; // yyyy-mm-dd
  startDate: string; // yyyy-mm-dd
  clientCompany: string;
  clientRegNo: string;
  clientAddress: string; // one line per address line
  clientRep: string;
  clientDesignation: string;
  clientEmail: string;
  clientPhone: string;
  services: string; // one per line
  deliverables: string; // one per line
  exclusions: string; // one per line
  feeModel: FeeModel;
  monthlyFee: string;
  commissionPercent: string;
  salesTarget: string;
  projectFee: string;
  projectSchedule: string;
  setupFee: string;
  paymentDays: string;
  lateFeePercent: string;
  adBudget: string;
  termMonths: string;
  noticeDays: string;
  revisionRounds: string;
  approvalDays: string;
  reporting: string;
  nonSolicitMonths: string;
  portfolio: boolean;
  noticeEmail: string;
  additionalTerms: string; // one per line
  signed: boolean;
};

export const chargesMonthly = (m: FeeModel) => m === 'fixed' || m === 'fixed_commission';
export const chargesCommission = (m: FeeModel) => m === 'commission' || m === 'fixed_commission';

const bdt = (s: string) => `BDT ${money0.format(toNumber(s))}`;
const count = (s: string, unit: string) => {
  const n = toNumber(s);
  return `${money0.format(n)} ${unit}${n === 1 ? '' : 's'}`;
};
const filled = (s: string) => s.trim().length > 0;

/** The fee in one line, for the key terms. */
export function feeSummary(d: ContractData) {
  if (d.feeModel === 'project') return `${bdt(d.projectFee)} for the project`;
  const target = toNumber(d.salesTarget);
  const share = `${money0.format(toNumber(d.commissionPercent))}% of Delivered Sales${
    target ? `, in months when they reach ${bdt(d.salesTarget)}` : ''
  }`;
  if (d.feeModel === 'commission') return share;
  const monthly = `${bdt(d.monthlyFee)} a month`;
  return d.feeModel === 'fixed' ? monthly : `${monthly}, plus ${share}`;
}

export function renderContract(d: ContractData, signatureUrl: string) {
  const client = esc(d.clientCompany.trim());
  const project = d.feeModel === 'project';
  const monthly = chargesMonthly(d.feeModel);
  const commission = chargesCommission(d.feeModel);
  const target = toNumber(d.salesTarget);
  const share = `${money0.format(toNumber(d.commissionPercent))}%`;
  const start = longDate(d.startDate);
  const term = toNumber(d.termMonths);
  const notice = count(d.noticeDays, 'day');
  const payWithin = count(d.paymentDays, 'day');
  const lateFee = toNumber(d.lateFeePercent);
  const setup = toNumber(d.setupFee);
  const rounds = toNumber(d.revisionRounds);
  const nonSolicit = toNumber(d.nonSolicitMonths);
  const services = lines(d.services).map(esc);
  const deliverables = lines(d.deliverables).map(esc);
  const exclusions = lines(d.exclusions).map(esc);
  const extra = lines(d.additionalTerms).map(esc);
  const contact = [d.clientEmail, d.clientPhone].filter(filled).map((s) => esc(s.trim()));

  /* Page 1: the parties and the key terms. */
  const opening = [
    block(
      '<div class="title">Service Agreement</div><p class="subtitle">Digital marketing services</p>',
    ),
    block(
      `<div class="meta" style="grid-template-columns:1fr 1fr 1fr">
        <div><span class="label">Agreement no.</span><span class="val">${esc(d.agreementNo)}</span></div>
        <div><span class="label">Agreement date</span><span class="val">${longDate(d.agreementDate)}</span></div>
        <div><span class="label">Start date</span><span class="val">${start}</span></div>
      </div>`,
    ),
    block(
      `<div class="parties">
        <div>
          <span class="label">The agency</span>
          <span class="party">Muvance Digital</span>
          <p>House 22, Road 2A, Nikunja 2<br>Khilkhet, Dhaka, Bangladesh</p>
          <p>Represented by ${strong('Alvi Noman')}, Chief Executive Officer</p>
          <p class="as">In this agreement, “Muvance”</p>
        </div>
        <div>
          <span class="label">The client</span>
          <span class="party">${client}</span>
          ${filled(d.clientAddress) ? `<p>${lines(d.clientAddress).map(esc).join('<br>')}</p>` : ''}
          ${filled(d.clientRegNo) ? `<p>Trade licence / BIN: ${esc(d.clientRegNo)}</p>` : ''}
          <p>Represented by ${strong(esc(d.clientRep))}${
            filled(d.clientDesignation) ? `, ${esc(d.clientDesignation)}` : ''
          }</p>
          ${contact.length ? `<p>${contact.join('<br>')}</p>` : ''}
          <p class="as">In this agreement, the “Client”</p>
        </div>
      </div>`,
    ),
    block(
      `The Client wishes to engage Muvance to provide the services described below, and Muvance agrees to provide them. The parties agree to the following terms, which take effect from ${strong(start)}.`,
      'para',
    ),
  ];

  const keyTerms = [
    ['Fee', feeSummary(d)],
    ['One-time setup fee', setup ? bdt(d.setupFee) : ''],
    ['Payment', `Within ${payWithin} of the invoice date`],
    [
      'Ad Spend',
      toNumber(d.adBudget)
        ? `Paid by the Client, separately from the fee. Planned budget: ${bdt(d.adBudget)} a month`
        : 'Paid by the Client, separately from the fee',
    ],
    [
      'Term',
      project
        ? 'From the start date until the project is complete'
        : term
          ? `${count(d.termMonths, 'month')} from the start date, then month to month`
          : 'Month to month from the start date',
    ],
    ['Notice to end', `${notice} in writing`],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `<tr><td>${label}</td><td>${esc(value ?? '')}</td></tr>`)
    .join('');

  const definitions = [
    `${strong('Ad Spend')} means the money paid to advertising platforms to run the Client's advertisements.`,
    `${strong('Deliverables')} means the finished work Muvance hands over to the Client under this agreement, such as advertisements, videos, designs, copy and pages.`,
    ...(commission
      ? [
          `${strong('Delivered Sales')} means the total value of the Client's orders delivered to and paid for by customers in a calendar month, from every sales channel covered by the Services, after discounts and excluding delivery charges, cancelled orders and returned orders.`,
        ]
      : []),
    `${strong('Platforms')} means third-party services used to provide the Services, such as Meta, Google, TikTok, website hosts, payment gateways and couriers.`,
    `${strong('Services')} means the work described in the “Services” section, and anything added to it in writing.`,
  ];

  const fees: Part[] = [];
  if (project) {
    fees.push(`The Client will pay Muvance a fee of ${strong(bdt(d.projectFee))} for the project.`);
    if (filled(d.projectSchedule)) fees.push(`Payment schedule: ${esc(d.projectSchedule.trim())}`);
  }
  if (monthly)
    fees.push(
      `The Client will pay Muvance a fixed fee of ${strong(`${bdt(d.monthlyFee)} a month`)}, invoiced in advance at the start of each month of service.`,
    );
  if (commission) {
    fees.push(
      `The Client will ${monthly ? 'also ' : ''}pay Muvance ${strong(`${share} of Delivered Sales`)} for each calendar month, invoiced after the month ends.${
        target
          ? ` This share is payable only for months in which Delivered Sales reach the target of ${strong(bdt(d.salesTarget))}. When the target is reached, it is calculated on all Delivered Sales of that month; when it is not, no share is payable for that month. If the Services cover only part of a calendar month, the target is reduced in proportion.`
          : ''
      }`,
      'Within 5 days of the end of each month, the Client will give Muvance a complete and accurate record of its orders, deliveries and returns for that month. Orders placed during the term but delivered within 30 days after it ends count as Delivered Sales.',
      'Muvance may ask to see the courier, store and payment records that support the figures, on reasonable notice. If a check shows that Delivered Sales were under-reported, the Client will pay the difference within 7 days.',
    );
  }
  if (setup)
    fees.push(`A one-time setup fee of ${strong(bdt(d.setupFee))} is payable before work begins.`);
  fees.push(
    `Each invoice is payable within ${strong(payWithin)} of its date, by a payment method shown on the invoice or on pay.muvance.com. If the Client disputes part of an invoice, it will say so in writing before the due date and pay the rest on time.`,
    'Fees do not include VAT or other taxes that apply by law, which are added where due. If the Client must deduct tax at source, it will deposit the tax and give Muvance the certificate or challan for it.',
    `${
      lateFee
        ? `Overdue amounts carry a late charge of ${money0.format(lateFee)}% a month until they are paid. `
        : ''
    }If an invoice is more than 7 days overdue, Muvance may pause the Services after telling the Client in writing, until it is paid. Timelines move accordingly.`,
    'Fees already paid for work done or time reserved are not refundable, except where this agreement or the law says otherwise.',
  );

  const list: Clause[] = [
    {
      title: 'Key terms',
      parts: [
        { raw: `<table class="summary">${keyTerms}</table>` },
        'The sections below explain these terms in full and form part of the same agreement.',
      ],
    },
    { title: 'Definitions', parts: ['In this agreement:', { bullets: definitions }] },
    {
      title: 'Services',
      parts: [
        'Muvance will provide the following Services to the Client:',
        { bullets: services },
        ...(deliverables.length
          ? [
              project ? 'The Deliverables are:' : 'The Deliverables are, unless agreed otherwise:',
              { bullets: deliverables },
            ]
          : []),
        ...(exclusions.length
          ? ['The following are not included in the fee:', { bullets: exclusions }]
          : []),
        'Muvance will provide the Services with reasonable skill and care, using suitably experienced people. It may use trusted freelancers or partners and remains responsible for their work.',
        'Work outside this scope is quoted separately and begins once the Client has approved the quote in writing.',
      ],
    },
    {
      title: "Client's responsibilities",
      parts: [
        'So that Muvance can do its work well and on time, the Client will:',
        {
          bullets: [
            'give Muvance the product information, prices, stock updates, brand material and access it needs, promptly;',
            'name one contact person who can make decisions and give approvals;',
            'confirm, pack and deliver customer orders and handle customer service, returns and refunds, unless these are part of the Services; and',
            'tell Muvance in good time about price changes, stock shortages, offers and anything else that affects the advertising.',
          ],
        },
        'Muvance is not responsible for delays or results caused by late or incorrect information, approvals or access from the Client. Timelines are extended by the length of any such delay.',
      ],
    },
    {
      title: 'Approvals and revisions',
      parts: [
        `Muvance will share Deliverables with the Client for approval before they are published. The Client will approve them or ask for changes within ${strong(count(d.approvalDays, 'working day'))}.`,
        ...(rounds
          ? [
              `Each Deliverable includes up to ${strong(`${count(d.revisionRounds, 'round')} of revisions`)}. Further rounds, or changes to work already approved, may be charged separately after Muvance has told the Client the cost.`,
            ]
          : []),
        'Approval by email or in the agreed chat group counts as written approval. The Client is responsible for checking that product claims, prices and offers in approved work are correct.',
        'Muvance may adjust budgets, audiences, bids and the variations of approved advertisements without separate approval, as part of managing campaigns day to day.',
      ],
    },
    {
      title: 'Ad accounts and Ad Spend',
      parts: [
        "The Client owns its ad accounts, pages, pixels, website, domain and customer data. It will give Muvance access through each Platform's partner or team access, and not by sharing personal passwords.",
        `Ad Spend is paid by the Client and is separate from Muvance's fee.${
          toNumber(d.adBudget)
            ? ` The planned budget is ${strong(`${bdt(d.adBudget)} a month`)}.`
            : ''
        } Muvance will not go above the budget the Client has approved without written permission.`,
        'If Muvance arranges Ad Spend or ad credit for the Client, the Client pays for it in advance, at the rate agreed at the time.',
        "Platforms set their own rules. Muvance will follow them with care, but it does not control and is not responsible for a Platform's decisions, including rejected advertisements, restricted accounts, outages, or changes in prices or policies. It will help the Client to appeal or recover where possible.",
      ],
    },
    {
      title: 'Reporting and communication',
      parts: [
        `Muvance will report on the performance of the Services ${strong(esc(d.reporting.trim().toLowerCase() || 'monthly'))}, covering the main results, what was done and what comes next.`,
        'The parties will use one agreed channel for day-to-day communication. Muvance replies during its working hours, Saturday to Thursday, 11:00 AM to 7:00 PM, excluding public holidays.',
      ],
    },
    { title: 'Fees and payment', parts: fees },
    {
      title: 'Results',
      parts: [
        'Muvance will work with professional care towards the goals agreed with the Client. Advertising results also depend on the product, price, stock, competition, season, Platforms and customers, so Muvance does not guarantee a particular number of sales, leads, followers or return on Ad Spend.',
        'Any forecasts, targets or examples of past work are estimates and illustrations, not promises.',
      ],
    },
    {
      title: 'Ownership of work',
      parts: [
        'The Client keeps ownership of everything it provides, including its name, logo, photographs and product information, and allows Muvance to use them to provide the Services.',
        'Once the Client has paid in full for the final Deliverables, they belong to the Client. Until then they remain the property of Muvance, and the Client may use them only while its payments are up to date.',
        'Muvance keeps ownership of its methods, templates, tools, software, working files and unused ideas. Where any of these are part of a Deliverable, the Client may use them as part of it, without time limit or extra charge. Working files can be supplied for an agreed fee.',
        'Stock images, music, fonts, plugins and similar third-party material remain subject to the licence of their owners.',
        d.portfolio
          ? "Muvance may show the finished work, the Client's name and logo in its portfolio and marketing. It will not publish the Client's sales figures or other confidential results without written permission."
          : "Muvance will not use the Client's name, logo or the finished work in its portfolio or marketing without written permission.",
      ],
    },
    {
      title: 'Confidentiality and customer data',
      parts: [
        "Each party will keep the other's confidential information private, including sales figures, costs, customer lists, strategies, pricing and access details. It will use this information only for this agreement, and share it only with people who need it for that purpose and are bound to protect it.",
        'This does not apply to information that is public, was already known, was developed independently, or must be disclosed by law.',
        "Muvance will use the personal data of the Client's customers only to provide the Services, protect it with reasonable security measures, and tell the Client without delay if it learns of unauthorised access. The Client confirms that it is entitled to share this data.",
        'These obligations continue for 2 years after this agreement ends, and for customer data, for as long as Muvance holds it.',
      ],
    },
    {
      title: "Each party's assurances",
      parts: [
        'Each party confirms that it has the authority to enter into this agreement and will follow the laws that apply to it.',
        'The Client confirms that its products are lawful, genuine and safe to sell, that it holds the licences it needs, and that the information and material it provides are accurate and do not infringe the rights of others.',
        'Muvance confirms that the original work it creates for the Client will not knowingly copy or infringe the work of others.',
      ],
    },
    {
      title: 'Responsibility and liability',
      parts: [
        'Each party will compensate the other for reasonable losses from a claim by a third party that is caused by breaking its assurances above. The party receiving the claim will tell the other promptly and give it a fair chance to respond.',
        'Neither party is liable to the other for indirect losses, or for loss of profit, sales, data or goodwill. This does not reduce the fees payable under this agreement.',
        `Muvance's total liability under this agreement is limited to the fees the Client paid to Muvance ${
          project
            ? 'for the project'
            : 'in the 3 months before the event that gave rise to the claim'
        }.`,
        'Nothing in this agreement limits liability for fraud, wilful misconduct, or anything that cannot be limited by law.',
      ],
    },
    {
      title: 'Term and ending the agreement',
      parts: [
        project
          ? `This agreement starts on ${strong(start)} and continues until the project is complete and paid for in full.`
          : term
            ? `This agreement starts on ${strong(start)} and runs for an initial term of ${strong(count(d.termMonths, 'month'))}. After that it continues from month to month until either party ends it.`
            : `This agreement starts on ${strong(start)} and continues from month to month until either party ends it.`,
        `Either party may end this agreement by giving the other ${strong(`${notice}' written notice`.replace("day' ", "day's "))}${
          !project && term
            ? ', to take effect at the end of the initial term or any time after it'
            : ''
        }.`,
        'Either party may end it immediately in writing if the other seriously breaks its terms and does not put this right within 14 days of being asked to in writing, or if the other becomes insolvent or stops doing business.',
        'Muvance may refuse or stop work that it reasonably believes is unlawful, misleading or against the rules of a Platform.',
      ],
    },
    {
      title: 'When the agreement ends',
      parts: [
        `The Client will pay for all Services provided${commission ? ', and the share of Delivered Sales due,' : ''} up to the end date, together with any costs Muvance has already committed to with the Client's approval.`,
        "Within 7 working days of the end date and payment of all amounts due, Muvance will hand over the final Deliverables, and any of the Client's material it holds. It will remove its own access to the Client's accounts, or the Client may do so.",
        'The sections on fees, ownership, confidentiality, liability, and disputes continue after this agreement ends.',
      ],
    },
    ...(nonSolicit
      ? [
          {
            title: "Each other's people",
            parts: [
              `During this agreement and for ${strong(count(d.nonSolicitMonths, 'month'))} after it ends, neither party will directly approach an employee or regular freelancer of the other who worked on the Services to hire them, without written permission. General job advertisements are not affected.`,
            ],
          },
        ]
      : []),
    {
      title: "Events outside a party's control",
      parts: [
        'Neither party is responsible for a delay or failure caused by events outside its reasonable control, such as natural disasters, political unrest, government action, or major internet, power or Platform outages. It will tell the other party promptly and resume as soon as it can. Payment for work already done remains due.',
        'If such an event lasts more than 30 days, either party may end this agreement in writing.',
      ],
    },
    {
      title: 'Disputes and governing law',
      parts: [
        'This agreement is governed by the laws of Bangladesh.',
        'If there is a dispute, the parties will first try to settle it in good faith through their senior representatives, within 30 days of one notifying the other in writing.',
        'A dispute not settled in this way will be referred to arbitration by a sole arbitrator appointed by both parties under the Arbitration Act, 2001. The arbitration will take place in Dhaka, in Bangla or English, and the decision will be final and binding.',
        'Subject to this, the courts of Dhaka have jurisdiction. Either party may ask a court for urgent protection at any time.',
      ],
    },
    ...(extra.length ? [{ title: 'Additional terms', parts: extra }] : []),
    {
      title: 'General',
      parts: [
        `Formal notices must be in writing and delivered by hand, courier or email to the addresses in this agreement${
          filled(d.noticeEmail)
            ? `. Notices to Muvance by email go to ${strong(esc(d.noticeEmail.trim()))}`
            : ', or others given in writing'
        }.`,
        'Muvance is an independent contractor. Nothing in this agreement creates a partnership, joint venture or employment between the parties.',
        'This agreement is the whole agreement between the parties about the Services and replaces earlier proposals and discussions. Changes are valid only when both parties agree to them in writing.',
        'Neither party may transfer this agreement without the written consent of the other, which will not be unreasonably withheld.',
        'If any part of this agreement cannot be enforced, the rest stays in force. A delay in using a right does not mean giving it up.',
        'This agreement may be signed in two copies, one for each party, and by electronic signature where the law allows.',
      ],
    },
  ];

  const witness = `<div class="witness"><span class="label">Witness</span><p>Name <i></i></p><p>Signature <i></i></p></div>`;
  const closing = block(
    `<div class="accept-h">Signatures</div>
    <p class="declare">By signing below, the parties confirm that they have read, understood and agreed to this agreement, and that the people signing are authorised to do so.</p>
    <div class="sign">
      <div>
        <div class="who">For Muvance Digital</div>
        <div class="sigbox">${
          d.signed
            ? `<img class="sigimg" alt="Signature of Alvi Noman" src="${esc(signatureUrl)}">`
            : ''
        }</div>
        <div class="signame">Alvi Noman</div>
        <div class="sigmeta">Chief Executive Officer</div>
        <div class="sigmeta">Date: ____ / ____ / ________</div>
        ${witness}
      </div>
      <div>
        <div class="who">For ${client}</div>
        <div class="sigbox"></div>
        <div class="signame">${esc(d.clientRep)}</div>
        <div class="sigmeta">${filled(d.clientDesignation) ? esc(d.clientDesignation) : 'Authorised representative'}</div>
        <div class="sigmeta">Date: ____ / ____ / ________</div>
        ${witness}
      </div>
    </div>`,
    'closing',
  );

  return pagedDocument({
    fileName: contractFileName(d),
    running: `Service Agreement · ${d.clientCompany.trim()}`,
    referenceNo: d.agreementNo,
    initials: ['Muvance', 'Client'],
    flow: [...opening, clauses(list), closing].join('\n'),
    style: `
  .parties{ display:grid; grid-template-columns:1fr 1fr; gap:8mm; margin-top:3mm; }
  .parties > div{ background:var(--soft); border-radius:2.5mm; padding:4.5mm 5mm; overflow-wrap:anywhere;
                  -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .party{ display:block; color:var(--ink); font-weight:600; font-size:12pt; letter-spacing:-.01em; line-height:1.3; }
  .parties p{ margin:1.6mm 0 0; font-size:8.8pt; line-height:1.5; }
  .parties .as{ color:var(--muted); }
  .accept-h{ margin-top:0; padding-top:0; border-top:0; }
  .para{ margin-top:4mm; }
  .witness{ margin-top:8mm; }
  .witness p{ display:flex; align-items:flex-end; gap:3mm; margin:3.5mm 0 0; font-size:8.5pt; color:var(--muted); }
  .witness i{ flex:1; border-bottom:1px solid var(--line); }
`,
  });
}

export const contractFileName = (d: ContractData) =>
  `Service_Agreement_${d.clientCompany.trim().replace(/[^\p{L}\p{M}\p{N}]+/gu, '_') || 'draft'}`;
