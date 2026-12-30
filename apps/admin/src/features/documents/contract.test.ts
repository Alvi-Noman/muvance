import { describe, expect, it } from 'vitest';
import { feeSummary, renderContract, type ContractData } from './contract-template';

const base: ContractData = {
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
  services: 'Ads\nVideos',
  deliverables: '',
  exclusions: '',
  feeModel: 'commission',
  monthlyFee: '30,000',
  commissionPercent: '5',
  salesTarget: '1000000',
  projectFee: '50000',
  projectSchedule: 'Half now, half later.',
  setupFee: '',
  paymentDays: '7',
  lateFeePercent: '',
  adBudget: '',
  termMonths: '3',
  noticeDays: '30',
  revisionRounds: '2',
  approvalDays: '1',
  reporting: 'Every month',
  nonSolicitMonths: '0',
  portfolio: true,
  noticeEmail: '',
  additionalTerms: '',
  signed: false,
};

describe('client contract', () => {
  it('states the fee for each way of paying', () => {
    expect(feeSummary(base)).toBe('5% of Delivered Sales, in months when they reach BDT 1,000,000');
    expect(feeSummary({ ...base, feeModel: 'fixed' })).toBe('BDT 30,000 a month');
    expect(feeSummary({ ...base, feeModel: 'fixed_commission', salesTarget: '' })).toBe(
      'BDT 30,000 a month, plus 5% of Delivered Sales',
    );
    expect(feeSummary({ ...base, feeModel: 'project' })).toBe('BDT 50,000 for the project');
  });

  it('only includes the terms that apply', () => {
    const fixed = renderContract({ ...base, feeModel: 'fixed' }, 'sig.png');
    expect(fixed).not.toContain('Delivered Sales');
    expect(fixed).not.toContain('late charge');
    const project = renderContract({ ...base, feeModel: 'project' }, 'sig.png');
    expect(project).toContain('Half now, half later.');
    expect(project).not.toContain('initial term');
    expect(renderContract({ ...base, lateFeePercent: '2' }, 'sig.png')).toContain(
      'late charge of 2% a month',
    );
  });

  it('escapes what is typed, and is signed only when asked', () => {
    const html = renderContract(base, 'sig.png');
    expect(html).not.toContain('<b>&');
    expect(html).toContain('Acme &lt;b&gt;&amp; Sons');
    expect(html).not.toContain('sig.png');
    expect(renderContract({ ...base, signed: true }, 'sig.png')).toContain('sig.png');
    expect(html).toContain('1 working day<');
  });
});
