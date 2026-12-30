import { useMemo, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/misc';
import {
  chargesCommission,
  chargesMonthly,
  contractFileName,
  feeModelLabels,
  feeModels,
  renderContract,
  type ContractData,
  type FeeModel,
} from './contract-template';
import { DocumentPreview } from './DocumentPreview';
import { printHtml } from './print';
import signatureUrl from './signature.png';
import { toIsoDate, toNumber } from './templates';
import { INVOICE_CLIENTS_KEY, readStored, useDraft, type SavedClient } from './use-draft';

const DRAFT_KEY = 'muvance.documents.contract';

const agreementNoFor = (iso: string) => `MD/SA/${iso}`;

function newContract(): ContractData {
  const today = toIsoDate(new Date());
  return {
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
      'Advertising strategy and campaign structure for Facebook and Instagram',
      'Setting up, managing and improving campaigns every day',
      'Regular testing of new creatives, audiences and offers',
      'Retargeting of past visitors and customers',
      'Pixel and Conversions API tracking',
    ].join('\n'),
    deliverables: '',
    exclusions: [
      'Ad Spend and any charges or taxes added by Platforms',
      'Website hosting, domains, apps and other third-party subscriptions',
      'Courier, packaging and product costs',
      'Fees for models, influencers, locations and outside studios',
    ].join('\n'),
    feeModel: 'commission',
    monthlyFee: '',
    commissionPercent: '',
    salesTarget: '',
    projectFee: '',
    projectSchedule:
      '50% before work begins and 50% on completion, before final files are handed over.',
    setupFee: '',
    paymentDays: '7',
    lateFeePercent: '',
    adBudget: '',
    termMonths: '3',
    noticeDays: '30',
    revisionRounds: '2',
    approvalDays: '2',
    reporting: 'Every month',
    nonSolicitMonths: '12',
    portfolio: true,
    noticeEmail: '',
    additionalTerms: '',
    signed: true,
  };
}

type TextKey = {
  [K in keyof ContractData]: ContractData[K] extends string ? K : never;
}[keyof ContractData];

export function ContractPage() {
  const [contract, setContract, update] = useDraft(DRAFT_KEY, newContract);
  const [clients] = useState(() => readStored<SavedClient[]>(INVOICE_CLIENTS_KEY, []));
  const [printing, setPrinting] = useState(false);

  // The signature has to be an absolute URL inside the print frame.
  const html = useMemo(
    () => renderContract(contract, new URL(signatureUrl, window.location.href).href),
    [contract],
  );
  const monthly = chargesMonthly(contract.feeModel);
  const commission = chargesCommission(contract.feeModel);
  const project = contract.feeModel === 'project';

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

  const share = toNumber(contract.commissionPercent);
  const problems = [
    !contract.agreementNo.trim() && 'the agreement number',
    !contract.agreementDate && 'the agreement date',
    !contract.startDate && 'the start date',
    !contract.clientCompany.trim() && 'the client company',
    !contract.clientAddress.trim() && "the client's address",
    !contract.clientRep.trim() && 'who signs for the client',
    !contract.services.trim() && 'the services',
    monthly && toNumber(contract.monthlyFee) <= 0 && 'the monthly fee',
    commission && (share <= 0 || share > 100) && 'a share of sales between 0 and 100%',
    project && toNumber(contract.projectFee) <= 0 && 'the project fee',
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
            <CardHeader
              title="Scope"
              description="One per line. Each line becomes a bullet point."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {list('services', 'Services', 'What Muvance will do.', undefined, 6)}
              {list(
                'deliverables',
                'Deliverables (optional)',
                'How many of what, and how often.',
                '12 static ads a month\n4 short videos a month',
                3,
              )}
              {list('exclusions', 'Not included', 'Leave empty to leave this out.', undefined, 5)}
            </div>
          </Card>

          <Card>
            <CardHeader title="Fees" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="How the client pays" className="sm:col-span-2">
                {(p) => (
                  <Select
                    {...p}
                    value={contract.feeModel}
                    onChange={(e) => update('feeModel', e.target.value as FeeModel)}
                  >
                    {feeModels.map((m) => (
                      <option key={m} value={m}>
                        {feeModelLabels[m]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              {monthly && number('monthlyFee', 'Monthly fee (BDT)', '30,000')}
              {commission && number('commissionPercent', 'Share of delivered sales (%)', '5')}
              {commission &&
                number(
                  'salesTarget',
                  'Monthly sales target (BDT, optional)',
                  '10,00,000',
                  'No share is charged in months below it.',
                )}
              {project && number('projectFee', 'Project fee (BDT)', '50,000')}
              {project &&
                list('projectSchedule', 'Payment schedule', 'When each part is due.', '', 2)}
              {number('setupFee', 'One-time setup fee (BDT, optional)')}
              {number('adBudget', 'Planned ad budget a month (BDT, optional)', '1,00,000')}
              {number('paymentDays', 'Days to pay an invoice', '7')}
              {number(
                'lateFeePercent',
                'Late charge (% a month, optional)',
                '2',
                'Leave empty for no late charge.',
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Terms" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {!project &&
                number('termMonths', 'Initial term (months)', '3', '0 makes it month to month.')}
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
