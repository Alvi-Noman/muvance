import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { calendarOf, meetingTypeLabels, type MeetingType } from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { RotateCcw } from 'lucide-react';
import { Field, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useScheduleMeeting } from './leads-api';
import { SlotPicker } from './SlotPicker';

type ScheduleMeetingModalProps = {
  leadId: string;
  leadName: string;
  open: boolean;
  onClose: () => void;
  defaultType?: MeetingType;
  /** The lead is in To requalify: shows where the booking comes from (the meeting is marked). */
  fromRequalify?: boolean;
};

/** The 10k Website call is offered only for leads from Webfolio. */
const meetingChoices = (defaultType: MeetingType): MeetingType[] => [
  ...(defaultType === 'webfolio' ? (['webfolio'] as const) : []),
  'discovery',
  'proposal',
  'intake',
  'presentation',
];

/** You pick the time yourself, 9 AM to 11 PM (not limited to the website's booking hours). */
export function ScheduleMeetingModal({
  leadId,
  leadName,
  open,
  onClose,
  defaultType = 'proposal',
  fromRequalify = false,
}: ScheduleMeetingModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Schedule a meeting"
      description={`With ${leadName}. Times are in your own time zone.`}
      className="sm:max-w-2xl"
    >
      {open && (
        <ScheduleForm key={defaultType} {...{ leadId, onClose, defaultType, fromRequalify }} />
      )}
    </Modal>
  );
}

function ScheduleForm({
  leadId,
  onClose,
  defaultType,
  fromRequalify,
}: {
  leadId: string;
  onClose: () => void;
  defaultType: MeetingType;
  fromRequalify: boolean;
}) {
  const schedule = useScheduleMeeting(leadId);
  const [type, setType] = useState<MeetingType>(defaultType);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [duration, setDuration] = useState(30);
  const [notes, setNotes] = useState('');
  const valid = !!startsAt;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!startsAt) return;
    schedule.mutate(
      { type, startsAt, durationMinutes: duration, notes },
      {
        onSuccess: () => {
          toast.success(`${meetingTypeLabels[type]} scheduled`);
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {fromRequalify && (
        <p className="flex items-start gap-2 rounded-xl bg-violet-50 px-4 py-3 text-sm text-violet-900">
          <RotateCcw className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            From <strong className="font-medium">To requalify</strong>. The meeting and the lead are
            marked <strong className="font-medium">Requalified</strong>, so everyone can see where
            they came from.
          </span>
        </p>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">Meeting</legend>
        <div className="grid grid-cols-2 gap-2">
          {meetingChoices(defaultType).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              onClick={() => {
                // Another calendar has other free times.
                if (calendarOf(t) !== calendarOf(type)) setStartsAt(null);
                setType(t);
              }}
              className={cn(
                'rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors',
                type === t
                  ? 'border-neutral-950 bg-neutral-950 text-white'
                  : 'border-black/10 hover:border-black/25',
              )}
            >
              {meetingTypeLabels[t]}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Length">
        {(p) => (
          <Select {...p} value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {[30, 45, 60, 90].map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </Select>
        )}
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">Day and time</legend>
        <SlotPicker
          value={startsAt}
          onChange={setStartsAt}
          durationMinutes={duration}
          calendar={calendarOf(type)}
        />
      </fieldset>
      <Field label="Notes" hint="Optional: what you learned on the call back, what to cover.">
        {(p) => (
          <Textarea
            {...p}
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={fromRequalify ? 'e.g. Has a shop, sells about 3 lakh a month' : undefined}
          />
        )}
      </Field>
      {valid && (
        <p className="rounded-xl bg-neutral-50 px-4 py-3 text-sm text-neutral-600">
          {meetingTypeLabels[type]} on{' '}
          <span className="font-medium text-neutral-900">{formatDateTime(startsAt!)}</span>.
        </p>
      )}
      {schedule.isError && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorMessage(schedule.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid} loading={schedule.isPending}>
          Schedule
        </Button>
      </div>
    </form>
  );
}
