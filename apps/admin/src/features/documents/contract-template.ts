/**
 * The client contract (service agreement): a multi-page A4 document in the style of the
 * appointment letter. There are three kinds: a monthly service charge (with an optional paid
 * trial), a percentage of sales, and a share of profit. Page 1 has the parties and the key terms;
 * the numbered clauses follow, and the last page is for signatures. The pages themselves come from
 * paged-document.ts. Everything typed into the form is escaped before it lands in the HTML.
 */
import { block, clauses, pagedDocument, strong, type Clause, type Part } from './paged-document';
import { esc, lines, longDate, money0, toNumber } from './templates';

export const contractTypes = ['service', 'sales', 'profit'] as const;
export type ContractType = (typeof contractTypes)[number];
export const contractTypeLabels: Record<ContractType, string> = {
  service: 'Service charge',
  sales: 'Sales percentage',
  profit: 'Profit sharing',
};

/** Whose bank account customers' money goes to. */
export const collectors = ['client', 'agency', 'joint'] as const;
export type Collector = (typeof collectors)[number];
export const collectorLabels: Record<Collector, string> = {
  client: "The client's account",
  agency: "Muvance's account",
  joint: 'A joint account',
};

export const adPayers = ['client', 'agency', 'shared'] as const;
export type AdPayer = (typeof adPayers)[number];
export const adPayerLabels: Record<AdPayer, string> = {
  client: 'The client',
  agency: 'Muvance',
  shared: 'Both, split by percentage',
};

export type ExternalCharge = { name: string; rate: string };

export type ContractData = {
  type: ContractType;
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
  /** Whether to describe the weekly process of testing, reporting and scripts. */
  weekly: boolean;
  externalCharges: ExternalCharge[];
  /* Service charge */
  monthlyFee: string;
  trialDays: string; // '0' for no trial
  trialFee: string;
  /* Sales percentage and profit sharing */
  sharePercent: string;
  salesTarget: string; // optional; with a sales percentage, nothing is charged below it
  profitCosts: string; // profit sharing only, one per line
  collector: Collector;
  accountDetails: string; // one per line
  adPayer: AdPayer;
  adAgencyPercent: string; // Muvance's part when shared
  /* All */
  adBudget: string;
  paymentDays: string;
  lateFeePercent: string;
  termMonths: string;
  noticeDays: string;
  portfolio: boolean;
  noticeEmail: string;
  additionalTerms: string; // one per line
  signed: boolean;
};

const bdt = (n: number) => `BDT ${money0.format(n)}`;
const count = (s: string, unit: string) => {
  const n = toNumber(s);
  return `${money0.format(n)} ${unit}${n === 1 ? '' : 's'}`;
};
const filled = (s: string) => s.trim().length > 0;

/** The trial and what is left to pay after it, or null without one. */
export function trialOf(d: Pick<ContractData, 'type' | 'trialDays' | 'trialFee' | 'monthlyFee'>) {
  const days = toNumber(d.trialDays);
  if (d.type !== 'service' || !days) return null;
  const fee = toNumber(d.trialFee);
  return { days, fee, rest: Math.max(0, toNumber(d.monthlyFee) - fee) };
}

/** Whether a line mentions editing videos, in any wording: "Video editing", "Reels edit", "Filming and editing". */
export const isVideoEditing = (s: string) =>
  /\bedit(s|ing|or|ors)?\b/i.test(s) && /\b(videos?|reels?|footage|clips?|film(s|ing)?)\b/i.test(s);

/** Video editing is either one of the services or an external charge, never both. */
export const includesVideoEditing = (services: string) =>
  lines(services).some(
    (s) => isVideoEditing(s) && !/\b(not|no|without|except|exclud\w*)\b/i.test(s),
  );

/** The line without its video editing: "Video production and editing" → "Video production". */
export function withoutVideoEditing(line: string) {
  if (!isVideoEditing(line)) return line;
  const rest = line
    .replace(/\b((videos?|reels?)\s+)?edit(s|ing|or|ors)?\b/i, '')
    .replace(/\s*(,|&|\+|\/|\band\b)\s*(?=(,|&|\+|\/|\band\b|$))/gi, '')
    .replace(/^\s*(,|&|\+|\/|and\b)\s*/i, '')
    .trim();
  // Only a bare "reels", "of videos" or "(500 a video)" left: the line was about editing.
  const about = rest.replace(
    /\b(of|for|the|all|a|per|short|videos?|reels?|footage|clips?)\b/gi,
    '',
  );
  if (!/[a-z]{3}/i.test(about) || isVideoEditing(rest)) return '';
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

export const VIDEO_EDITING_CHARGE: ExternalCharge = {
  name: 'Video editing',
  rate: 'BDT 500 per video',
};

/** The external charges a new contract starts with, after the advertising cost. */
export const defaultCharges: ExternalCharge[] = [
  { name: 'Video production', rate: 'Starts from BDT 1,000 per video' },
  VIDEO_EDITING_CHARGE,
  { name: 'Models and influencers', rate: "At the artist's own rate" },
  { name: 'Product photography', rate: 'Quoted in advance' },
  { name: 'Separate videography', rate: 'Quoted in advance' },
  { name: 'Website or landing page', rate: 'Free of charge' },
  { name: 'Domain and hosting', rate: 'At actual cost' },
];

/** The charges the form started with before, and what replaces each one. */
const OLD_CHARGES: Record<string, { rate: string; now: string[] }> = {
  'Video production (filming)': {
    rate: 'Quoted in advance',
    now: ['Video production', 'Separate videography'],
  },
  'Video editing': { rate: 'Quoted in advance', now: ['Video editing'] },
  'Models, influencers and voice-over artists': {
    rate: 'Quoted in advance',
    now: ['Models and influencers'],
  },
  'Product photography': { rate: 'Quoted in advance', now: ['Product photography'] },
  'Website or landing page work': { rate: 'Quoted in advance', now: ['Website or landing page'] },
  'Domain, hosting, apps and paid tools': { rate: 'At actual cost', now: ['Domain and hosting'] },
  'Stock footage, images and music': { rate: 'At actual cost', now: [] },
};

/** A saved draft's charges with today's defaults. Rows that were typed or changed stay as they are. */
export function upgradeCharges(charges: ExternalCharge[], services: string): ExternalCharge[] {
  const isOld = (c: ExternalCharge) => OLD_CHARGES[c.name]?.rate === c.rate;
  const wanted = new Set(charges.filter(isOld).flatMap((c) => OLD_CHARGES[c.name]?.now ?? []));
  // Choosing "included" used to delete this row. It is now only left out of the contract.
  if (includesVideoEditing(services) && !charges.some((c) => isVideoEditing(c.name))) {
    wanted.add(VIDEO_EDITING_CHARGE.name);
  }
  return [...defaultCharges.filter((c) => wanted.has(c.name)), ...charges.filter((c) => !isOld(c))];
}

/** The charges as the contract lists them: no video editing when it is one of the services. */
export function listedCharges(d: Pick<ContractData, 'services' | 'externalCharges'>) {
  if (!includesVideoEditing(d.services)) return d.externalCharges;
  return d.externalCharges
    .map((c) => ({ ...c, name: withoutVideoEditing(c.name) }))
    .filter((c) => c.name.trim());
}

/** The fee in one line, for the key terms. */
export function feeSummary(d: ContractData) {
  if (d.type === 'service') return `${bdt(toNumber(d.monthlyFee))} a month`;
  const percent = `${money0.format(toNumber(d.sharePercent))}%`;
  if (d.type === 'profit') return `${percent} of each month's Net Profit`;
  const target = toNumber(d.salesTarget);
  return `${percent} of each month's Sales${target ? `, in months when they reach ${bdt(target)}` : ''}`;
}

/** Who pays for the ads, in one line. */
export function adCostSummary(d: ContractData) {
  // With a service charge the ads are always the client's cost.
  if (d.type === 'service' || d.adPayer === 'client') return 'Paid by the Client';
  if (d.adPayer === 'agency') return 'Paid by Muvance';
  const ours = toNumber(d.adAgencyPercent);
  return `Shared: Muvance ${money0.format(ours)}%, the Client ${money0.format(100 - ours)}%`;
}

export function renderContract(d: ContractData, signatureUrl: string) {
  const client = esc(d.clientCompany.trim());
  const service = d.type === 'service';
  const sales = d.type === 'sales';
  const profit = d.type === 'profit';
  const target = sales ? toNumber(d.salesTarget) : 0;
  const share = `${money0.format(toNumber(d.sharePercent))}%`;
  const base = profit ? 'Net Profit' : 'Sales';
  const trial = trialOf(d);
  const goal = toNumber(d.salesTarget);
  const goalText = goal
    ? `the target of ${strong(`${bdt(goal)} in Sales a month`)}`
    : 'the sales target agreed between the parties';
  const adBudget = toNumber(d.adBudget);
  const adPayer = service ? 'client' : d.adPayer;
  const start = longDate(d.startDate);
  const term = toNumber(d.termMonths);
  const notice = count(d.noticeDays, 'day');
  const payWithin = count(d.paymentDays, 'day');
  const lateFee = toNumber(d.lateFeePercent);
  const services = lines(d.services).map(esc);
  const editing = includesVideoEditing(d.services);
  const extra = lines(d.additionalTerms).map(esc);
  const contact = [d.clientEmail, d.clientPhone].filter(filled).map((s) => esc(s.trim()));

  /* Page 1: the parties and the key terms. */
  const opening = [
    block(
      `<div class="title">Service Agreement</div><p class="subtitle">Digital marketing services · ${contractTypeLabels[d.type]}</p>`,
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

  const collectorTerms: Record<Collector, string> = {
    client: "The Client's bank account",
    agency: "Muvance's bank account",
    joint: 'A joint bank account of both parties',
  };
  // In profit sharing, whoever paid a cost gets it back before the profit is split.
  const refund = profit
    ? ' Agreed Costs are first refunded to the party that paid them, and the Net Profit is then shared.'
    : '';
  const settlement: Record<Collector, string[]> = {
    client: [
      `Customers' payments, including cash on delivery collected by couriers, go to ${strong("the Client's bank account")}.`,
      `Muvance will invoice its share${profit ? ', together with any Agreed Costs it has paid,' : ''} after the end of each month. The Client will pay within ${strong(payWithin)} of the invoice date.`,
    ],
    agency: [
      `Customers' payments, including cash on delivery collected by couriers, go to ${strong("Muvance's bank account")}. Muvance receives this money on behalf of the Client and will keep a clear record of it.`,
      `Within ${strong(payWithin)} of the end of each month, Muvance will send the Client a statement of the money received, keep its own share, and transfer the rest to the Client.${refund}`,
      'Apart from its share and amounts the Client has agreed to, Muvance will not use or hold back the money it has received for the Client.',
    ],
    joint: [
      `Customers' payments, including cash on delivery collected by couriers, go to ${strong('a joint bank account')} held in the names of both parties. Both can see its statements at any time, and a withdrawal needs the approval of both.`,
      `Within ${strong(payWithin)} of the end of each month, the parties will agree the figures and pay each party its share from the account.${refund}`,
      'Bank charges on the account are shared equally. When this agreement ends, the parties will settle all amounts due and close the account.',
    ],
  };

  const keyTerms = [
    ['Type of contract', contractTypeLabels[d.type]],
    [service ? 'Service charge' : "Muvance's share", feeSummary(d)],
    [
      'Deliverables',
      'No fixed quantities. All necessary marketing efforts towards the sales target',
    ],
    ['Sales target', goal ? `${bdt(goal)} a month` : ''],
    [
      'Trial',
      trial
        ? `${trial.days} days for ${bdt(trial.fee)}, non-refundable. ${bdt(trial.rest)} more to continue`
        : '',
    ],
    ["Customers' payments go to", service ? '' : collectorTerms[d.collector]],
    [
      'Ad Spend',
      `${adCostSummary(d)}${adBudget ? `. Planned budget: ${bdt(adBudget)} a month` : ''}`,
    ],
    [
      service ? 'Payment' : 'Monthly settlement',
      service
        ? `In advance each month, within ${payWithin} of the invoice date`
        : d.collector === 'client'
          ? `Within ${payWithin} of Muvance's invoice`
          : `Within ${payWithin} of the end of each month`,
    ],
    [
      'Term',
      term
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
    `${strong('Creative')} means one advertisement design, image or video that is tested or run.`,
    `${strong('Deliverables')} means the finished work Muvance hands over to the Client under this agreement, such as designs, scripts, copy and advertisements.`,
    `${strong('External Charges')} means costs that are not part of Muvance's fee, as listed in the “External Charges” section.`,
    ...(service && !goal
      ? []
      : [
          `${strong('Sales')} means the total value of the Client's orders delivered to customers in a calendar month, from every channel covered by the Services, after discounts and excluding delivery charges, cancelled orders and returned orders.`,
        ]),
    ...(profit
      ? [
          `${strong('Net Profit')} means the Sales of a calendar month, less the Agreed Costs of that month.`,
          `${strong('Agreed Costs')} means only the costs listed in the “Profit sharing” section.`,
        ]
      : []),
    `${strong('Platforms')} means third-party services used to provide the Services, such as Meta, Google, TikTok, website hosts, payment gateways and couriers.`,
    `${strong('Services')} means the work described in the “Services” section, and anything added to it in writing.`,
  ];

  const invoiceTerms: Part[] = [
    'If the Client disputes part of an invoice, it will say so in writing before the due date and pay the rest on time.',
    'Fees do not include VAT or other taxes that apply by law, which are added where due. If the Client must deduct tax at source, it will deposit the tax and give Muvance the certificate or challan for it.',
    `${
      lateFee
        ? `Overdue amounts carry a late charge of ${money0.format(lateFee)}% a month until they are paid. `
        : ''
    }If a payment is more than 7 days overdue, Muvance may pause the Services after telling the Client in writing, until it is paid. Timelines move accordingly.`,
  ];

  const trialClause: Clause[] = trial
    ? [
        {
          title: 'Trial period',
          parts: [
            `The Services begin with a trial of ${strong(`${trial.days} days`)} from ${strong(start)}, so that the Client can see how Muvance works. The trial fee is ${strong(bdt(trial.fee))}, payable before the trial begins.`,
            `The trial fee is ${strong('non-refundable')}, whether or not the Client continues.`,
            `To continue, the Client pays the remaining ${strong(bdt(trial.rest))} of the first month's service charge by the last day of the trial. The trial fee counts towards that first month, which runs from the start date.`,
            'If the Client does not wish to continue, it may stop at any time during the trial by telling Muvance in writing, with no notice period and without paying the remaining amount.',
            'If the remaining amount is not paid by the last day of the trial, the Services stop and this agreement ends, unless Muvance agrees in writing to extend the time. Neither party then owes the other anything further, except External Charges the Client has already approved.',
          ],
        },
      ]
    : [];

  const fees: Clause[] = service
    ? [
        {
          title: 'Service charge and payment',
          parts: [
            `The Client will pay Muvance a service charge of ${strong(`${bdt(toNumber(d.monthlyFee))} a month`)}, in advance for each month of service.${
              trial ? ' The first month is paid as set out in the “Trial period” section.' : ''
            }`,
            `Each invoice is payable within ${strong(payWithin)} of its date, by a payment method shown on the invoice or on pay.muvance.com.`,
            ...invoiceTerms,
            'Service charges already paid for work done or time reserved are not refundable, except where this agreement or the law says otherwise.',
          ],
        },
      ]
    : [
        {
          title: profit ? 'Profit sharing' : 'Sales percentage',
          parts: [
            `For each calendar month, Muvance receives ${strong(`${share} of ${base}`)} as its fee for the Services.${
              profit
                ? ` The remaining ${money0.format(100 - toNumber(d.sharePercent))}% belongs to the Client.`
                : ''
            }${
              target
                ? ` This is due only for months in which Sales reach ${strong(bdt(target))}, and is then calculated on all Sales of that month.`
                : ''
            }`,
            ...(profit
              ? [
                  'Net Profit is Sales less these Agreed Costs, each supported by a bill, receipt or record:',
                  { bullets: ['Ad Spend', ...lines(d.profitCosts).map(esc)] },
                  'Any other cost, such as rent, salaries, loans or equipment, is not deducted unless both parties agree in writing.',
                  `${strong('Muvance does not bear losses.')} If the Agreed Costs of a month are higher than its Sales, the loss is the Client's alone. It is not carried forward or deducted from Muvance's share of any other month, and the Client will still refund any Agreed Costs Muvance has paid, within ${payWithin} of the end of that month.`,
                ]
              : ["Muvance does not bear any loss made by the Client's business."]),
            `Within 5 days of the end of each month, the parties will share complete and accurate records of that month's orders, deliveries, returns${
              profit ? ', payments and costs' : ' and payments'
            }. Orders placed during the term but delivered within 30 days after it ends count as Sales.`,
            'Either party may check the courier, store, bank and payment records that support the figures, on reasonable notice. If a check shows a mistake, the difference is paid within 7 days.',
          ],
        },
        {
          title: "Customers' payments and settlement",
          parts: [
            ...settlement[d.collector].map((text) => text),
            ...(filled(d.accountDetails)
              ? ['The account is:', { bullets: lines(d.accountDetails).map(esc) }]
              : []),
            'The account may be changed only by written agreement. Neither party will ask customers to pay into any other account.',
            ...(d.collector === 'client' ? invoiceTerms : invoiceTerms.slice(1, 2)),
          ],
        },
      ];

  const adText = {
    client: `Ad Spend is paid by the Client and is separate from Muvance's fee.`,
    agency: profit
      ? 'Ad Spend is paid in advance by Muvance.'
      : 'Ad Spend is paid by Muvance out of its share of Sales, and is not charged to the Client.',
    shared: `Ad Spend is shared: Muvance pays ${strong(`${money0.format(toNumber(d.adAgencyPercent))}%`)} and the Client pays ${strong(`${money0.format(100 - toNumber(d.adAgencyPercent))}%`)}. Each party provides its part before the advertisements run.`,
  }[adPayer];

  const charges = [
    ['Advertising cost (Ad Spend)', adCostSummary(d)],
    ...listedCharges(d)
      .filter((c) => filled(c.name))
      .map((c) => [c.name.trim(), c.rate.trim() || 'Quoted in advance']),
  ]
    .map(([name, rate]) => `<tr><td>${esc(name ?? '')}</td><td>${esc(rate ?? '')}</td></tr>`)
    .join('');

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
        `${strong('Deliverables: no fixed quantities.')} Muvance will undertake all necessary marketing efforts to achieve ${goalText}. The number of designs, scripts, advertisements and campaigns is not fixed. Muvance decides it by what the sales need, and may change it at any time.`,
        'Muvance will provide the Services with reasonable skill and care, using suitably experienced people. It may use trusted freelancers or partners and remains responsible for their work.',
        'Work outside this scope is quoted separately and begins once the Client has approved the quote in writing.',
      ],
    },
    ...(d.weekly
      ? [
          {
            title: 'How we work each week',
            parts: [
              'Muvance tests new Creatives regularly and puts the budget behind those that sell. These are normally graphic designs, which Muvance makes at no extra charge.',
              'Each week follows the same process:',
              {
                bullets: [
                  `${strong('Test.')} Muvance designs the Creatives and runs them as advertisements.`,
                  `${strong('Report.')} Muvance sends the Client a report showing which Creatives are performing and which are not.`,
                  `${strong('Script.')} Muvance writes video scripts based on what is working.`,
                  `${strong('Film.')} The Client makes the videos from these scripts and sends them to Muvance.`,
                  ...(editing ? [`${strong('Edit.')} Muvance edits the videos.`] : []),
                  `${strong('Run.')} Muvance runs the videos as advertisements, and the results guide the next week.`,
                ],
              },
              editing
                ? "Video editing is included in Muvance's fee. Filming is not, and Muvance can arrange it as an External Charge."
                : "Filming and video editing are not part of Muvance's fee. Muvance can arrange them as an External Charge.",
              'If videos, access or Ad Spend are late, the work for that week may be delayed or reduced.',
            ],
          },
        ]
      : []),
    {
      title: "Client's responsibilities",
      parts: [
        'So that Muvance can do its work well and on time, the Client will:',
        {
          bullets: [
            'give Muvance the product information, prices, stock updates, brand material and access it needs, promptly;',
            ...(d.weekly
              ? [
                  "make videos from Muvance's scripts and send them in good time for the week's advertisements;",
                ]
              : []),
            'name one contact person who can make decisions;',
            'confirm, pack and deliver customer orders and handle customer service, returns and refunds, unless these are part of the Services; and',
            'tell Muvance in good time about price changes, stock shortages, offers and anything else that affects the advertising.',
          ],
        },
        'Muvance is not responsible for delays or results caused by late or incorrect information or access from the Client. Timelines are extended by the length of any such delay.',
      ],
    },
    ...trialClause,
    ...fees,
    {
      title: 'External Charges',
      parts: [
        'These costs are separate from the Services, and are paid as shown:',
        { raw: `<table class="summary">${charges}</table>` },
        `Muvance will tell the Client the cost and get written approval before any External Charge is taken on. ${
          profit
            ? 'Except for Ad Spend, they are paid by the Client and count as Agreed Costs.'
            : `${adPayer === 'client' ? 'They' : 'Except for Ad Spend, they'} are paid by the Client in advance, either to the supplier or to Muvance.`
        }`,
      ],
    },
    {
      title: 'Ad accounts and Ad Spend',
      parts: [
        "The Client owns its ad accounts, pages, pixels, website, domain and customer data. It will give Muvance access through each Platform's partner or team access, and not by sharing personal passwords.",
        `${adText}${
          adBudget ? ` The planned budget is ${strong(`${bdt(adBudget)} a month`)}.` : ''
        } Muvance will not go above the approved budget without the Client's written permission.`,
        ...(adPayer === 'client'
          ? [
              'If Muvance arranges Ad Spend or ad credit for the Client, the Client pays for it in advance, at the rate agreed at the time.',
            ]
          : []),
        "Platforms set their own rules. Muvance will follow them with care, but it does not control and is not responsible for a Platform's decisions, including rejected advertisements, restricted accounts, outages, or changes in prices or policies. It will help the Client to appeal or recover where possible.",
      ],
    },
    {
      title: 'Reporting and communication',
      parts: [
        'Muvance will report regularly on the performance of the Services, covering the main results, what was done and what comes next.',
        'The parties will use one agreed channel for day-to-day communication. Muvance replies during its working hours, Saturday to Thursday, 11:00 AM to 7:00 PM, excluding public holidays.',
      ],
    },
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
        `Muvance's total liability under this agreement is limited to the fees Muvance received in the 3 months before the event that gave rise to the claim.`,
        'Nothing in this agreement limits liability for fraud, wilful misconduct, or anything that cannot be limited by law.',
      ],
    },
    {
      title: 'Term and ending the agreement',
      parts: [
        term
          ? `This agreement starts on ${strong(start)} and runs for an initial term of ${strong(count(d.termMonths, 'month'))}. After that it continues from month to month until either party ends it.`
          : `This agreement starts on ${strong(start)} and continues from month to month until either party ends it.`,
        `${trial ? 'After the trial, either' : 'Either'} party may end this agreement by giving the other ${strong(`${notice}${toNumber(d.noticeDays) === 1 ? "'s" : "'"} written notice`)}${
          term ? ', to take effect at the end of the initial term or any time after it' : ''
        }.`,
        'Either party may end it immediately in writing if the other seriously breaks its terms and does not put this right within 14 days of being asked to in writing, or if the other becomes insolvent or stops doing business.',
        'Muvance may refuse or stop work that it reasonably believes is unlawful, misleading or against the rules of a Platform.',
      ],
    },
    {
      title: 'When the agreement ends',
      parts: [
        `The Client will pay for all Services provided up to the end date${service ? '' : `, and the parties will settle ${base} up to that date`}, together with any costs Muvance has already committed to with the Client's approval.`,
        "Within 7 working days of the end date and payment of all amounts due, Muvance will hand over the final Deliverables, and any of the Client's material it holds. It will remove its own access to the Client's accounts, or the Client may do so.",
        'The sections on fees, ownership, confidentiality, liability, and disputes continue after this agreement ends.',
      ],
    },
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
