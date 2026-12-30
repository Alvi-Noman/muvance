import { describe, expect, it } from 'vitest';
import {
  adCostSummary,
  collectors,
  feeSummary,
  renderContract,
  trialOf,
  type ContractData,
} from './contract-template';

const base: ContractData = {
  type: 'service',
  agreementNo: 'MD/SA/2026-12-30',
  agreementDate: '2026-12-30',
  startDate: '2027-01-01',
  clientCompany: 'Acme <b>& Sons</b>',
  clientRegNo: '',
  clientAddress: 'Road 2\nDhaka',
  clientRep: 'Someone',
  clientDesignation: 'Owner',
  clientEmail: 'a@example.com',
  clientPhone: '',
  services: 'Media buying\nGraphic design',
  weekly: true,
  externalCharges: [{ name: 'Video editing', rate: 'BDT 1,000 a video' }],
  monthlyFee: '30,000',
  trialDays: '7',
  trialFee: '2,500',
  sharePercent: '5',
  salesTarget: '',
  profitCosts: 'Cost of the products sold',
  collector: 'client',
  accountDetails: '',
  adPayer: 'agency',
  adAgencyPercent: '40',
  adBudget: '',
  paymentDays: '7',
  lateFeePercent: '',
  termMonths: '3',
  noticeDays: '30',
  revisionRounds: '2',
  approvalDays: '1',
  reporting: 'Every week',
  nonSolicitMonths: '0',
  portfolio: true,
  noticeEmail: '',
  additionalTerms: '',
  signed: false,
};
const render = (d: Partial<ContractData>) => renderContract({ ...base, ...d }, 'sig.png');

describe('client contract', () => {
  it('service charge: a trial whose fee counts towards the first month', () => {
    expect(trialOf(base)).toEqual({ days: 7, fee: 2500, rest: 27500 });
    expect(feeSummary(base)).toBe('BDT 30,000 a month');
    const html = render({});
    expect(html).toContain('non-refundable');
    expect(html).toContain('BDT 27,500');
    expect(html).toContain('How we work each week');
    expect(html).toContain('BDT 1,000 a video');
    // Ads are always the client's cost here, and there is no money to collect or share.
    expect(adCostSummary(base)).toBe('Paid by the Client');
    expect(html).not.toContain('Net Profit');
    expect(html).not.toContain('joint bank account');
    expect(render({ trialDays: '0' })).not.toContain('Trial period');
  });

  it('has no fixed quantities, only the sales target', () => {
    const html = render({});
    expect(html).toContain('Deliverables: no fixed quantities.');
    expect(html).toContain('the sales target agreed between the parties');
    const withTarget = render({ salesTarget: '10,00,000' });
    expect(withTarget).toContain('BDT 1,000,000 in Sales a month');
    expect(withTarget).toContain('orders delivered to customers');
    // For a service charge the target is a goal, not a condition for the fee.
    expect(feeSummary({ ...base, salesTarget: '10,00,000' })).toBe('BDT 30,000 a month');
    expect(render({ weekly: false })).not.toContain('How we work each week');
  });

  it('sales percentage: says who collects the money and who pays for ads', () => {
    expect(feeSummary({ ...base, type: 'sales' })).toBe("5% of each month's Sales");
    const pages = collectors.map((collector) => render({ type: 'sales', collector }));
    expect(new Set(pages).size).toBe(3);
    expect(pages[2]).toContain('a joint bank account');
    expect(pages[0]).toContain('Paid by Muvance');
    expect(pages[0]).not.toContain('Trial period');
    expect(pages[0]).not.toContain('Net Profit');
    expect(adCostSummary({ ...base, type: 'sales', adPayer: 'shared' })).toBe(
      'Shared: Muvance 40%, the Client 60%',
    );
  });

  it('profit sharing: lists the costs, and Muvance bears no loss', () => {
    const html = render({ type: 'profit', sharePercent: '30' });
    expect(html).toContain('30% of Net Profit');
    expect(html).toContain('Cost of the products sold');
    expect(html).toContain('Muvance does not bear losses.');
  });

  it('video editing is either a service or an external charge', () => {
    expect(render({})).toContain('Filming and video editing are not part of');
    const included = render({ services: 'Media buying\nVideo editing', externalCharges: [] });
    expect(included).toContain('Video editing is included in');
    expect(included).toContain('Muvance edits the videos');
  });

  it('sales are orders delivered', () => {
    const html = render({ type: 'sales' });
    expect(html).toContain('orders delivered to customers in a calendar month');
    expect(html).not.toContain('paid for by customers');
  });

  it('escapes what is typed, and is signed only when asked', () => {
    const html = render({});
    expect(html).not.toContain('<b>&');
    expect(html).toContain('Acme &lt;b&gt;&amp; Sons');
    expect(html).not.toContain('sig.png');
    expect(render({ signed: true })).toContain('sig.png');
  });
});
