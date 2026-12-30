import { useMemo, useState } from 'react';
import { Download, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/misc';
import {
  adPayerLabels,
  adPayers,
  collectorLabels,
  collectors,
  contractFileName,
  contractTypeLabels,
  contractTypes,
  includesVideoEditing,
  isVideoEditing,
  renderContract,
  trialOf,
  type AdPayer,
  type Collector,
  type ContractData,
  type ContractType,
  type ExternalCharge,
} from './contract-template';
import { DocumentPreview } from './DocumentPreview';
import { printHtml } from './print';
import signatureUrl from './signature.png';
import { formatAmount, toIsoDate, toNumber } from './templates';
import { INVOICE_CLIENTS_KEY, readStored, useDraft, type SavedClient } from './use-draft';

const DRAFT_KEY = 'muvance.documents.contract.v2';
/** Creatives tested a week with a service charge. */
const WEEKLY_TESTS = '8';

const agreementNoFor = (iso: string) => `MD/SA/${iso}`;

function newContract(): ContractData {
  const today = toIsoDate(new Date());
  return {
    type: 'service',
    agreementNo: agreementNoFor(today),
    agreementDate: today,
    startDate: today,
    clientCompany: '',
    clientRegNo: '',
    clientAddress: '',
    clientRep: '',
    clientDesignation: '',
    clientEmail: '',
    clientPhone: '',
    services: [
      'Media buying and online advertisement management',
      'Content strategy and script writing',
      'Graphic design',
    ].join('\n'),
    weeklyTests: WEEKLY_TESTS,
    externalCharges: [
      { name: 'Video production (filming)', rate: 'Quoted in advance' },
      { name: 'Video editing', rate: 'Quoted in advance' },
      { name: 'Models, influencers and voice-over artists', rate: 'Quoted in advance' },
      { name: 'Product photography', rate: 'Quoted in advance' },
      { name: 'Website or landing page work', rate: 'Quoted in advance' },
      { name: 'Domain, hosting, apps and paid tools', rate: 'At actual cost' },
      { name: 'Stock footage, images and music', rate: 'At actual cost' },
    ],
    monthlyFee: '',
    trialDays: '7',
    trialFee: '2,500',
    sharePercent: '',
    salesTarget: '',
    profitCosts: [
      'Cost of the products sold',
      'Packaging and delivery',
      'Courier charges for returned orders',
      'Payment gateway and cash on delivery charges',
      'External Charges approved by the Client',
    ].join('\n'),
    collector: 'client',
    accountDetails: '',
    adPayer: 'client',
    adAgencyPercent: '50',
    adBudget: '',
    paymentDays: '7',
    lateFeePercent: '',
    termMonths: '3',
    noticeDays: '30',
    revisionRounds: '2',
    approvalDays: '2',
    reporting: 'Every week',
    nonSolicitMonths: '12',
    portfolio: true,
    noticeEmail: '',
    additionalTerms: '',
    signed: true,
  };
}

/** Client details typed into the first version of this form are carried over. */
function initialContract(): ContractData {
  const old = readStored<Partial<ContractData>>('muvance.documents.contract', {});
  const blank = newContract();
  return {
    ...blank,
    clientCompany: old.clientCompany ?? '',
    clientRegNo: old.clientRegNo ?? '',
    clientAddress: old.clientAddress ?? '',
    clientRep: old.clientRep ?? '',
    clientDesignation: old.clientDesignation ?? '',
    clientEmail: old.clientEmail ?? '',
    clientPhone: old.clientPhone ?? '',
  };
}

type TextKey = {
  [K in keyof ContractData]: ContractData[K] extends string ? K : never;
}[keyof ContractData];

export function ContractPage() {
  const [contract, setContract, update] = useDraft(DRAFT_KEY, initialContract);
  const [clients] = useState(() => readStored<SavedClient[]>(INVOICE_CLIENTS_KEY, []));
  const [printing, setPrinting] = useState(false);

  // The signature has to be an absolute URL inside the print frame.
  const html = useMemo(
    () => renderContract(contract, new URL(signatureUrl, window.location.href).href),
    [contract],
  );
  const service = contract.type === 'service';
  const profit = contract.type === 'profit';
  const trial = trialOf(contract);

  const changeType = (type: ContractType) =>
    setContract((current) => ({
      ...current,
      type,
      // The weekly process comes with a service charge; it can be added to the others.
      weeklyTests:
        type === 'service'
          ? current.weeklyTests || WEEKLY_TESTS
          : current.type === 'service' && current.weeklyTests === WEEKLY_TESTS
            ? ''
            : current.weeklyTests,
    }));

  /** Moves video editing between the services and the external charges. */
  const changeVideoEditing = (included: boolean) =>
    setContract((current) => {
      const services = current.services.split('\n').filter((s) => !isVideoEditing(s));
      const charges = current.externalCharges.filter((c) => !isVideoEditing(c.name));
      return {
        ...current,
        services: [...services, ...(included ? ['Video editing'] : [])].join('\n'),
        externalCharges: included
          ? charges
          : [...charges, { name: 'Video editing', rate: 'Quoted in advance' }],
      };
    });

  const setCharge = (index: number, patch: Partial<ExternalCharge>) =>
    update(
      'externalCharges',
      contract.externalCharges.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    );

  const pickClient = (company: string) => {
    const saved = clients.find((c) => c.clientCompany.toLowerCase() === company.toLowerCase());
    setContract((current) => ({
      ...current,
      clientCompany: company,
      ...(saved && {
        clientRep: saved.clientContact,
        clientEmail: saved.clientEmail,
        clientAddress: saved.clientAddress,
      }),
    }));
  };

  const changeAgreementDate = (iso: string) =>
    setContract((current) => ({
      ...current,
      agreementDate: iso,
      agreementNo:
        current.agreementNo === agreementNoFor(current.agreementDate)
          ? agreementNoFor(iso)
          : current.agreementNo,
      startDate: current.startDate === current.agreementDate ? iso : current.startDate,
    }));

  const share = toNumber(contract.sharePercent);
  const adShare = toNumber(contract.adAgencyPercent);
  const problems = [
    !contract.agreementNo.trim() && 'the agreement number',
    !contract.agreementDate && 'the agreement date',
    !contract.startDate && 'the start date',
    !contract.clientCompany.trim() && 'the client company',
    !contract.clientAddress.trim() && "the client's address",
    !contract.clientRep.trim() && 'who signs for the client',
    !contract.services.trim() && 'the services',
    service && toNumber(contract.monthlyFee) <= 0 && 'the monthly service charge',
    trial && trial.fee <= 0 && 'the trial fee',
    trial && trial.fee > toNumber(contract.monthlyFee) && 'a trial fee below the monthly charge',
    !service && (share <= 0 || share > 100) && 'a percentage between 0 and 100',
    !service &&
      contract.adPayer === 'shared' &&
      (adShare <= 0 || adShare >= 100) &&
      "Muvance's part of the ad cost, between 0 and 100%",
    toNumber(contract.paymentDays) <= 0 && 'the days to pay',
    toNumber(contract.approvalDays) <= 0 && 'the days to approve',
    toNumber(contract.noticeDays) <= 0 && 'the notice period',
  ].filter(Boolean);

  const download = async () => {
    if (problems.length) {
      toast.error(`Add ${problems.join(', ')} first.`);
      return;
    }
    setPrinting(true);
    try {
      await printHtml(html, contractFileName(contract));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the PDF.');
    } finally {
      setPrinting(false);
    }
  };

  const startNew = () => {
    if (!window.confirm('Clear this contract and start a new one?')) return;
    setContract(newContract());
  };

  const text = (
    field: TextKey,
    label: string,
    placeholder?: string,
    hint?: string,
    className?: string,
  ) => (
    <Field label={label} hint={hint} className={className}>
      {(p) => (
        <Input
          {...p}
          placeholder={placeholder}
          value={contract[field]}
          onChange={(e) => update(field, e.target.value)}
        />
      )}
    </Field>
  );

  const number = (field: TextKey, label: string, placeholder?: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(p) => (
        <Input
          {...p}
          inputMode="decimal"
          placeholder={placeholder}
          value={contract[field]}
          onChange={(e) => update(field, e.target.value.replace(/[^\d.,]/g, ''))}
        />
      )}
    </Field>
  );

  const list = (field: TextKey, label: string, hint: string, placeholder?: string, rows = 5) => (
    <Field label={label} hint={hint} className="sm:col-span-2">
      {(p) => (
        <Textarea
          {...p}
          rows={rows}
          placeholder={placeholder}
          value={contract[field]}
          onChange={(e) => update(field, e.target.value)}
        />
      )}
    </Field>
  );

  const date = (field: TextKey, label: string, onChange = (v: string) => update(field, v)) => (
    <Field label={label}>
      {(p) => (
        <Input
          {...p}
          type="date"
          value={contract[field]}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );

  const check = (field: 'portfolio' | 'signed', label: string) => (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm text-neutral-800 sm:col-span-2">
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-hud"
        checked={contract[field]}
        onChange={(e) => update(field, e.target.checked)}
      />
      {label}
    </label>
  );

  return (
    <>
      <PageHeader
        title="Contract"
        description='A service agreement for a client. Fill in the details and download. In the print window, choose "Save as PDF".'
        actions={
          <>
            <Button variant="secondary" onClick={startNew}>
              <RotateCcw className="size-4" aria-hidden />
              New contract
            </Button>
            <Button onClick={download} loading={printing}>
              <Download className="size-4" aria-hidden />
              Download PDF
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Agreement" />
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              <Field label="Type of contract" className="sm:col-span-3">
                {(p) => (
                  <Select
                    {...p}
                    value={contract.type}
                    onChange={(e) => changeType(e.target.value as ContractType)}
                  >
                    {contractTypes.map((type) => (
                      <option key={type} value={type}>
                        {contractTypeLabels[type]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              {date('agreementDate', 'Agreement date', changeAgreementDate)}
              {date('startDate', 'Start date')}
              {text('agreementNo', 'Agreement no.', undefined, 'Add -2 for a second one that day.')}
            </div>
          </Card>

          <Card>
            <CardHeader title="Client" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field
                label="Company (legal name)"
                hint={
                  clients.length
                    ? 'Pick a client you invoiced to fill in their details.'
                    : undefined
                }
              >
                {(p) => (
                  <>
                    <Input
                      {...p}
                      list="contract-clients"
                      autoComplete="off"
                      placeholder="Bosphorus Clothing"
                      value={contract.clientCompany}
                      onChange={(e) => pickClient(e.target.value)}
                    />
                    <datalist id="contract-clients">
                      {clients.map((c) => (
                        <option key={c.clientCompany} value={c.clientCompany} />
                      ))}
                    </datalist>
                  </>
                )}
              </Field>
              {text('clientRegNo', 'Trade licence / BIN (optional)')}
              {text('clientRep', 'Signed by', 'Mushfeq Islam')}
              {text('clientDesignation', 'Their designation', 'Managing Director')}
              {text('clientEmail', 'Email', 'name@company.com')}
              {text('clientPhone', 'Phone', '01XXX-XXXXXX')}
              {list(
                'clientAddress',
                'Address',
                'One line per address line.',
                'Road 2, House 8, J Block\nBaridhara, Dhaka',
                2,
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title={contractTypeLabels[contract.type]} />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {service ? (
                <>
                  {number('monthlyFee', 'Monthly service charge (BDT)', '30,000')}
                  <Field label="Trial">
                    {(p) => (
                      <Select
                        {...p}
                        value={contract.trialDays}
                        onChange={(e) => update('trialDays', e.target.value)}
                      >
                        <option value="0">No trial</option>
                        <option value="7">7 days</option>
                        <option value="14">14 days</option>
                      </Select>
                    )}
                  </Field>
                  {trial &&
                    number(
                      'trialFee',
                      'Trial fee (BDT, non-refundable)',
                      '2,500',
                      trial.rest > 0
                        ? `They pay BDT ${formatAmount(trial.rest)} more after the trial to continue.`
                        : undefined,
                    )}
                </>
              ) : (
                <>
                  {number(
                    'sharePercent',
                    profit ? "Muvance's share of profit (%)" : 'Percentage of monthly sales (%)',
                    profit ? '30' : '5',
                  )}
                  {!profit &&
                    number(
                      'salesTarget',
                      'Monthly sales target (BDT, optional)',
                      '10,00,000',
                      'If filled in, nothing is charged in months below it.',
                    )}
                  <Field
                    label="Customers' payments go to"
                    className={profit ? undefined : 'sm:col-span-2'}
                  >
                    {(p) => (
                      <Select
                        {...p}
                        value={contract.collector}
                        onChange={(e) => update('collector', e.target.value as Collector)}
                      >
                        {collectors.map((c) => (
                          <option key={c} value={c}>
                            {collectorLabels[c]}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  {list(
                    'accountDetails',
                    'Account details (optional)',
                    'One per line. Printed in the contract.',
                    'Bank: …\nAccount name: …\nAccount no.: …',
                    3,
                  )}
                  <Field label="Who pays for ads">
                    {(p) => (
                      <Select
                        {...p}
                        value={contract.adPayer}
                        onChange={(e) => update('adPayer', e.target.value as AdPayer)}
                      >
                        {adPayers.map((a) => (
                          <option key={a} value={a}>
                            {adPayerLabels[a]}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  {contract.adPayer === 'shared' &&
                    number(
                      'adAgencyPercent',
                      "Muvance's part of the ad cost (%)",
                      '50',
                      'The client pays the rest.',
                    )}
                  {profit &&
                    list(
                      'profitCosts',
                      'Costs taken off before profit',
                      'One per line. Ad cost is always included.',
                      undefined,
                      5,
                    )}
                </>
              )}
              {number('adBudget', 'Planned ad budget a month (BDT, optional)', '1,00,000')}
              {number(
                'paymentDays',
                service || contract.collector === 'client'
                  ? 'Days to pay an invoice'
                  : 'Days to settle after month end',
                '7',
              )}
              {number(
                'lateFeePercent',
                'Late charge (% a month, optional)',
                '2',
                'Leave empty for no late charge.',
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Services" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {list('services', 'What Muvance will do', 'One per line.', undefined, 4)}
              <Field label="Video editing">
                {(p) => (
                  <Select
                    {...p}
                    value={includesVideoEditing(contract.services) ? 'included' : 'external'}
                    onChange={(e) => changeVideoEditing(e.target.value === 'included')}
                  >
                    <option value="external">External charge</option>
                    <option value="included">Included in our service</option>
                  </Select>
                )}
              </Field>
              {number(
                'weeklyTests',
                'Minimum creative tests a week',
                WEEKLY_TESTS,
                'Adds the weekly test, report and script process. 0 leaves it out.',
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="External charges"
              description="Costs outside your fee. Advertising cost is always listed first."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    update('externalCharges', [
                      ...contract.externalCharges,
                      { name: '', rate: 'Quoted in advance' },
                    ])
                  }
                >
                  <Plus className="size-3.5" aria-hidden />
                  Add charge
                </Button>
              }
            />
            <ul className="space-y-2 p-5">
              {contract.externalCharges.map((charge, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Input
                    aria-label="Charge"
                    placeholder="Video editing"
                    value={charge.name}
                    onChange={(e) => setCharge(i, { name: e.target.value })}
                  />
                  <Input
                    aria-label="Price"
                    placeholder="BDT 1,000 a video"
                    value={charge.rate}
                    onChange={(e) => setCharge(i, { rate: e.target.value })}
                  />
                  <Button
                    variant="danger-ghost"
                    size="icon"
                    aria-label="Remove charge"
                    title="Remove charge"
                    onClick={() =>
                      update(
                        'externalCharges',
                        contract.externalCharges.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Terms" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {number('termMonths', 'Initial term (months)', '3', '0 makes it month to month.')}
              {number('noticeDays', 'Notice to end (days)', '30')}
              {number('approvalDays', 'Client approves within (working days)', '2')}
              {number('revisionRounds', 'Revision rounds', '2', '0 leaves the limit out.')}
              <Field label="Reports">
                {(p) => (
                  <Select
                    {...p}
                    value={contract.reporting}
                    onChange={(e) => update('reporting', e.target.value)}
                  >
                    <option>Every week</option>
                    <option>Every two weeks</option>
                    <option>Every month</option>
                  </Select>
                )}
              </Field>
              {number(
                'nonSolicitMonths',
                'No hiring each other’s staff (months)',
                '12',
                'After the contract ends. 0 leaves it out.',
              )}
              {text(
                'noticeEmail',
                'Muvance email for notices (optional)',
                'name@muvance.com',
                undefined,
                'sm:col-span-2',
              )}
              {list(
                'additionalTerms',
                'Additional terms (optional)',
                'One per line. Each becomes a numbered term.',
                undefined,
                3,
              )}
              {check(
                'portfolio',
                "Muvance may show the work and the client's name in its portfolio",
              )}
              {check('signed', "Put Alvi Noman's signature on the contract")}
            </div>
          </Card>
        </div>

        <div className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto">
          <DocumentPreview html={html} title="Contract preview" />
        </div>
      </div>
    </>
  );
}
