import { useMemo, useState } from 'react';
import { Copy, Download, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/misc';
import { DocumentPreview } from './DocumentPreview';
import { printHtml } from './print';
import signatureUrl from './signature.png';
import {
  appointmentFileName,
  parseDate,
  renderAppointment,
  toIsoDate,
  type AppointmentData,
  type OfferData,
} from './templates';
import { OFFER_DRAFT_KEY, readStored, useDraft } from './use-draft';

const DRAFT_KEY = 'muvance.documents.appointment';

// The same terms the offer letter states.
const DEFAULT_CONDITIONS = [
  'Your salary will be paid monthly, subject to applicable tax deductions.',
  "During probation, either party may end employment with 7 days' written notice. After confirmation, the notice period is 30 days.",
  'You will keep all client and company information confidential during and after your employment.',
  'All other terms follow company policy.',
].join('\n');

const referenceFor = (iso: string) => {
  const d = parseDate(iso) ?? new Date();
  return `MD/HR/AL/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

function newAppointment(): AppointmentData {
  const today = toIsoDate(new Date());
  return {
    employeeName: '',
    employeeFirstName: '',
    designation: '',
    department: '',
    reportsTo: '',
    issueDate: today,
    referenceNo: referenceFor(today),
    joiningDate: '',
    employmentType: 'Full-time',
    placeOfWork: 'House 22, Road 2A, Nikunja 2, Khilkhet, Dhaka',
    workingDays: 'Saturday to Thursday (6 days a week), Friday off',
    officeHours: '11:00 AM – 7:00 PM',
    probation: '3 months from the date of joining',
    leave: '',
    monthlySalary: '',
    conditions: DEFAULT_CONDITIONS,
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
      designation: offer.designation ?? '',
      department: '',
      reportsTo: offer.reportsTo ?? '',
      joiningDate: offer.joiningDate ?? '',
      workingDays: offer.workingDays ?? blank.workingDays,
      officeHours: offer.officeHours ?? blank.officeHours,
      probation: offer.probation ?? blank.probation,
      monthlySalary: offer.monthlySalary ?? '',
    }));
    toast.success(`Copied from ${name}'s offer letter`);
  };

  const problems = [
    !letter.employeeName.trim() && "the employee's name",
    !letter.designation.trim() && 'the designation',
    !letter.issueDate && 'the date of issue',
    !letter.joiningDate && 'the joining date',
    !letter.monthlySalary.trim() && 'the salary',
  ].filter(Boolean);

  const download = async () => {
    if (problems.length) {
      toast.error(`Add ${problems.join(', ')} first.`);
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
  ) => (
    <Field label={label} hint={hint}>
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
              {text('designation', 'Designation', 'Business Development Executive')}
              {text('department', 'Department (optional)', 'Business Development')}
              {text('reportsTo', 'Reports to', 'Business Development Manager')}
              {text('employmentType', 'Employment type', 'Full-time')}
            </div>
          </Card>

          <Card>
            <CardHeader title="Letter" />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {date('issueDate', 'Date of issue', changeIssueDate)}
              {text('referenceNo', 'Reference')}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Terms"
              description="Anything you leave empty is left out of the letter."
            />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              {date('joiningDate', 'Date of joining')}
              {text('monthlySalary', 'Monthly salary, gross (BDT)', '25,000')}
              {text('workingDays', 'Working days')}
              {text('officeHours', 'Office hours')}
              {text('probation', 'Probation')}
              {text('leave', 'Leave (optional)', 'As per company policy')}
              <div className="sm:col-span-2">{text('placeOfWork', 'Place of work')}</div>
              <Field
                label="Conditions of employment"
                hint="One per line. Each line becomes a bullet point."
                className="sm:col-span-2"
              >
                {(p) => (
                  <Textarea
                    {...p}
                    rows={8}
                    value={letter.conditions}
                    onChange={(e) => update('conditions', e.target.value)}
                  />
                )}
              </Field>
            </div>
          </Card>
        </div>

        <div className="xl:sticky xl:top-6 xl:self-start">
          <DocumentPreview html={html} title="Appointment letter preview" />
        </div>
      </div>
    </>
  );
}
