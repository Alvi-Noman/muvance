import { useMemo, useState } from 'react';
import { Copy, Download, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/misc';
import {
  appointmentFileName,
  percentTotal,
  renderAppointment,
  salaryParts,
  type AppointmentData,
} from './appointment-template';
import { DocumentPreview } from './DocumentPreview';
import { printHtml } from './print';
import signatureUrl from './signature.png';
import { addDays, money0, parseDate, toIsoDate, toNumber, type OfferData } from './templates';
import { OFFER_DRAFT_KEY, readStored, useDraft } from './use-draft';

const DRAFT_KEY = 'muvance.documents.appointment';

const referenceFor = (iso: string) => {
  const d = parseDate(iso) ?? new Date();
  return `MD/HR/AL/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

function newAppointment(): AppointmentData {
  const today = toIsoDate(new Date());
  return {
    employeeName: '',
    employeeFirstName: '',
    employeeId: '',
    employeeAddress: '',
    designation: '',
    department: '',
    employmentType: 'Full-time',
    reportsTo: '',
    joiningDate: '',
    placeOfWork: 'House 22, Road 2A, Nikunja 2, Khilkhet, Dhaka',
    issueDate: today,
    referenceNo: referenceFor(today),
    returnByDate: addDays(today, 7),
    monthlySalary: '',
    basicPercent: '60',
    houseRentPercent: '30',
    medicalPercent: '5',
    conveyancePercent: '5',
    festivalBonus:
      "Two festival bonuses a year, each equal to one month's basic salary, once you have completed one year of continuous service.",
    providentFund: '',
    otherBenefits: '',
    workingDays: 'Saturday to Thursday (6 days a week), Friday off',
    officeHours: '11:00 AM – 7:00 PM',
    probation: '3 months from the date of joining',
    casualLeave: '10 days a year',
    sickLeave: '14 days a year, with a medical certificate where the company asks for one',
    annualLeave: '1 day for every 18 days worked, after one year of continuous service',
    festivalHolidays: '11 days a year, as announced by the company',
    probationNotice: '7 days',
    noticePeriod: '30 days',
    nonSolicitMonths: '12',
    responsibilities: '',
    joiningDocuments: [
      'A photocopy of your National ID card',
      'Two recent passport-size photographs',
      'Copies of your academic certificates',
      'A release letter from your previous employer, if you had one',
      'Your bank account details for salary payments',
      'Your TIN certificate, if you have one',
    ].join('\n'),
    additionalTerms: '',
  };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

export function AppointmentLetterPage() {
  const [letter, setLetter, update] = useDraft(DRAFT_KEY, newAppointment);
  const [printing, setPrinting] = useState(false);

  // The signature has to be an absolute URL inside the print frame.
  const html = useMemo(
    () => renderAppointment(letter, new URL(signatureUrl, window.location.href).href),
    [letter],
  );
  const parts = salaryParts(letter);
  const percents = percentTotal(letter);
  const percentsOk = Math.abs(percents - 100) < 0.001;

  const changeName = (name: string) =>
    setLetter((current) => ({
      ...current,
      employeeName: name,
      // Follow the full name until the first name is edited by hand.
      employeeFirstName:
        current.employeeFirstName === firstName(current.employeeName)
          ? firstName(name)
          : current.employeeFirstName,
    }));

  const changeIssueDate = (iso: string) =>
    setLetter((current) => ({
      ...current,
      issueDate: iso,
      referenceNo:
        current.referenceNo === referenceFor(current.issueDate)
          ? referenceFor(iso)
          : current.referenceNo,
      returnByDate:
        current.returnByDate === addDays(current.issueDate, 7)
          ? addDays(iso, 7)
          : current.returnByDate,
    }));

  const copyFromOffer = () => {
    const offer = readStored<Partial<OfferData>>(OFFER_DRAFT_KEY, {});
    const name = offer.candidateName?.trim();
    if (!name) {
      toast.error('There is no filled-in offer letter on this device.');
      return;
    }
    if (
      letter.employeeName.trim() &&
      !window.confirm(`Replace the details here with ${name}'s offer letter?`)
    )
      return;
    const blank = newAppointment();
    // Everything that describes a person is replaced, so nothing is left from someone else.
    setLetter((current) => ({
      ...current,
      employeeName: name,
      employeeFirstName: offer.candidateFirstName?.trim() || firstName(name),
      employeeId: '',
      employeeAddress: '',
      designation: offer.designation ?? '',
      department: '',
      reportsTo: offer.reportsTo ?? '',
      joiningDate: offer.joiningDate ?? '',
      workingDays: offer.workingDays ?? blank.workingDays,
      officeHours: offer.officeHours ?? blank.officeHours,
      probation: offer.probation ?? blank.probation,
      monthlySalary: offer.monthlySalary ?? '',
      responsibilities: offer.responsibilities ?? '',
    }));
    toast.success(`Copied from ${name}'s offer letter`);
  };

  const problems = [
    !letter.employeeName.trim() && "the employee's name",
    !letter.designation.trim() && 'the designation',
    !letter.issueDate && 'the date of issue',
    !letter.joiningDate && 'the joining date',
    !toNumber(letter.monthlySalary) && 'the salary',
    !letter.probation.trim() && 'the probation period',
    !letter.probationNotice.trim() && 'the notice during probation',
    !letter.noticePeriod.trim() && 'the notice period',
  ].filter(Boolean);

  const download = async () => {
    if (problems.length) {
      toast.error(`Add ${problems.join(', ')} first.`);
      return;
    }
    if (!percentsOk) {
      toast.error(`The salary breakdown adds up to ${money0.format(percents)}%, not 100%.`);
      return;
    }
    setPrinting(true);
    try {
      await printHtml(html, appointmentFileName(letter));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the PDF.');
    } finally {
      setPrinting(false);
    }
  };

  const startNew = () => {
    if (!window.confirm('Clear this appointment letter and start a new one?')) return;
    setLetter(newAppointment());
  };

  const text = (
    field: keyof AppointmentData,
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
          value={letter[field]}
          onChange={(e) => update(field, e.target.value)}
        />
      )}
    </Field>
  );

  const list = (
    field: keyof AppointmentData,
    label: string,
    hint: string,
    placeholder?: string,
    rows = 5,
  ) => (
    <Field label={label} hint={hint} className="sm:col-span-2">
      {(p) => (
        <Textarea
          {...p}
          rows={rows}
          placeholder={placeholder}
          value={letter[field]}
          onChange={(e) => update(field, e.target.value)}
        />
      )}
    </Field>
  );

  const date = (
    field: keyof AppointmentData,
    label: string,
    onChange = (v: string) => update(field, v),
  ) => (
    <Field label={label}>
      {(p) => (
        <Input
          {...p}
          type="date"
          value={letter[field]}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );

  const percent = (field: keyof AppointmentData, label: string) => {
    const part = parts.find((p) => p.label.startsWith(label));
    return (
      <Field label={`${label} %`} hint={part ? `BDT ${money0.format(part.amount)}` : '—'}>
        {(p) => (
          <Input
            {...p}
            inputMode="decimal"
            value={letter[field]}
            onChange={(e) => update(field, e.target.value)}
          />
        )}
      </Field>
    );
  };

  return (
    <>
      <PageHeader
        title="Appointment letter"
        description='Fill in the details and download. In the print window, choose "Save as PDF".'
        actions={
          <>
            <Button variant="secondary" onClick={copyFromOffer}>
              <Copy className="size-4" aria-hidden />
              Copy from offer letter
            </Button>
            <Button variant="secondary" onClick={startNew}>
              <RotateCcw className="size-4" aria-hidden />
              New letter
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
            <CardHeader title="Employee" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Full name">
                {(p) => (
                  <Input
                    {...p}
                    placeholder="Prottasha Mehbuba Abedin"
                    value={letter.employeeName}
                    onChange={(e) => changeName(e.target.value)}
                  />
                )}
              </Field>
              {text('employeeFirstName', 'Greeting name', 'Prottasha', 'Used in “Dear …,”')}
              {text('employeeId', 'Employee ID (optional)', 'MD-0012')}
              {list(
                'employeeAddress',
                'Address (optional)',
                'One line per address line.',
                'House 5, Road 3\nUttara, Dhaka',
                2,
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Position" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {text('designation', 'Designation', 'Business Development Executive')}
              {text('department', 'Department (optional)', 'Business Development')}
              {text('employmentType', 'Employment type', 'Full-time')}
              {text('reportsTo', 'Reports to (optional)', 'Business Development Manager')}
              {date('joiningDate', 'Date of joining')}
              {text('placeOfWork', 'Place of work')}
              {list(
                'responsibilities',
                'Responsibilities',
                'One per line. Each line becomes a bullet point.',
                'Follow up on incoming leads and convert them into clients.\nRun discovery calls and meetings with prospective clients.',
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Letter" />
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              {date('issueDate', 'Date of issue', changeIssueDate)}
              {text('referenceNo', 'Reference')}
              {date('returnByDate', 'Return signed copy by')}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Salary and benefits"
              description="The gross salary is split into the parts below. They must add up to 100%."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {text(
                'monthlySalary',
                'Monthly salary, gross (BDT)',
                '25,000',
                undefined,
                'sm:col-span-2',
              )}
              <div className="grid gap-4 sm:col-span-2 sm:grid-cols-4">
                {percent('basicPercent', 'Basic')}
                {percent('houseRentPercent', 'House rent')}
                {percent('medicalPercent', 'Medical')}
                {percent('conveyancePercent', 'Conveyance')}
              </div>
              {!percentsOk && (
                <p className="text-sm text-red-600 sm:col-span-2">
                  These add up to {money0.format(percents)}%. Make them add up to 100%.
                </p>
              )}
              {list(
                'festivalBonus',
                'Festival bonus',
                'Leave empty to leave it out of the letter.',
                undefined,
                2,
              )}
              {list(
                'providentFund',
                'Provident fund (optional)',
                'Leave empty if there is no provident fund.',
                "After confirmation, you and the company each contribute 10% of your basic salary to the company's provident fund.",
                2,
              )}
              {list(
                'otherBenefits',
                'Other benefits (optional)',
                'One per line, for example lunch, a mobile allowance or training.',
                'Lunch on working days\nMobile allowance of BDT 500 a month',
                3,
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Working time and leave"
              description="Leave types you leave empty are left out of the letter."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {text('workingDays', 'Working days')}
              {text('officeHours', 'Office hours')}
              {text('probation', 'Probation', undefined, undefined, 'sm:col-span-2')}
              {text('casualLeave', 'Casual leave')}
              {text('sickLeave', 'Sick leave')}
              {text('annualLeave', 'Annual (earned) leave')}
              {text('festivalHolidays', 'Festival holidays')}
            </div>
          </Card>

          <Card>
            <CardHeader title="Notice and other terms" />
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              {text('probationNotice', 'Notice during probation', '7 days')}
              {text('noticePeriod', 'Notice after confirmation', '30 days')}
              {text(
                'nonSolicitMonths',
                'No-poaching period (months)',
                '12',
                'Clients and staff, after leaving. 0 leaves it out.',
              )}
            </div>
            <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
              {list(
                'joiningDocuments',
                'Documents to bring on joining',
                'One per line. Leave empty to leave this section out.',
                undefined,
                6,
              )}
              {list(
                'additionalTerms',
                'Additional terms (optional)',
                'One per line. Each becomes a numbered term.',
                undefined,
                3,
              )}
            </div>
          </Card>
        </div>

        <div className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto">
          <DocumentPreview html={html} title="Appointment letter preview" />
        </div>
      </div>
    </>
  );
}
