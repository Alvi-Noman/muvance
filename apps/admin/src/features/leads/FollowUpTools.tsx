import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
  UNREACHABLE_AFTER_ATTEMPTS,
  callOutcomeLabels,
  callOutcomes,
  followUpChannelLabels,
  meetingTypeLabels,
  missedCallReasons,
  openStages,
  unansweredOutcomes,
  type CallOutcome,
  type FollowUpChannel,
  type FollowUpDto,
  type LeadDto,
  type MeetingDto,
} from '@muvance/shared';
import { AlarmClock, CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useAddActivity, useCreateFollowUp, useMoveLead, useUpdateFollowUp } from './leads-api';

/* ------------------------------------------------------------------ */
/* Picking when                                                        */
/* ------------------------------------------------------------------ */

const whenChoices = ['none', '2h', 'tomorrow', '3d', 'week', 'custom'] as const;
type WhenChoice = (typeof whenChoices)[number];

const whenLabels: Record<WhenChoice, string> = {
  none: 'No follow-up',
  '2h': 'In 2 hours',
  tomorrow: 'Tomorrow 11 AM',
  '3d': 'In 3 days',
  week: 'Next week',
  custom: 'Pick a time',
};

type When = { choice: WhenChoice; date: string; time: string };

const pad = (n: number) => String(n).padStart(2, '0');
const dateValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Days from today at 11 AM, your time. */
function daysAt11(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(11, 0, 0, 0);
  return d;
}

/** The chosen time as ISO, or null for none (or an unfinished custom time). Call it in handlers. */
function whenToIso(when: When): string | null {
  switch (when.choice) {
    case 'none':
      return null;
    case '2h': {
      // Rounded up to the next quarter hour.
      const d = new Date(Date.now() + 2 * 60 * 60_000);
      d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
      return d.toISOString();
    }
    case 'tomorrow':
      return daysAt11(1).toISOString();
    case '3d':
      return daysAt11(3).toISOString();
    case 'week':
      return daysAt11(7).toISOString();
    case 'custom': {
      const d = new Date(`${when.date}T${when.time}`);
      return when.date && when.time && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
    }
  }
}

function initialWhen(choice: WhenChoice): When {
  return { choice, date: dateValue(daysAt11(1)), time: '11:00' };
}

function WhenPicker({
  value,
  onChange,
  allowNone = true,
}: {
  value: When;
  onChange: (next: When) => void;
  allowNone?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {whenChoices
          .filter((c) => allowNone || c !== 'none')
          .map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={value.choice === c}
              onClick={() => onChange({ ...value, choice: c })}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                value.choice === c
                  ? 'border-neutral-950 bg-neutral-950 text-white'
                  : 'border-black/10 hover:border-black/25',
              )}
            >
              {whenLabels[c]}
            </button>
          ))}
      </div>
      {value.choice === 'custom' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            {(p) => (
              <Input
                {...p}
                type="date"
                required
                value={value.date}
                onChange={(e) => onChange({ ...value, date: e.target.value })}
              />
            )}
          </Field>
          <Field label="Time">
            {(p) => (
              <Input
                {...p}
                type="time"
                required
                step={300}
                value={value.time}
                onChange={(e) => onChange({ ...value, time: e.target.value })}
              />
            )}
          </Field>
        </div>
      )}
    </div>
  );
}

function ChannelPicker({
  value,
  onChange,
}: {
  value: FollowUpChannel;
  onChange: (c: FollowUpChannel) => void;
}) {
  return (
    <div className="flex gap-1.5" role="group" aria-label="How">
      {(['call', 'whatsapp', 'email', 'other'] as const).map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
            value === c ? 'bg-hud/15 text-hud' : 'text-neutral-500 hover:bg-black/5',
          )}
        >
          {followUpChannelLabels[c]}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Log a call                                                          */
/* ------------------------------------------------------------------ */

/** The follow-up each outcome suggests: try again soon, or when they asked. */
const suggestedWhen = (outcome: CallOutcome, attempts: number): WhenChoice => {
  if (outcome === 'no_answer') return attempts >= 2 ? 'tomorrow' : '2h';
  if (outcome === 'call_back' || outcome === 'other') return 'tomorrow';
  return 'none';
};

type CallLead = { id: string; name: string; callAttempts: number };

/**
 * Log a call and what happened, then set the next follow-up in the same step. Pass followUpId
 * when calling for a follow-up: logging the call finishes it. Pass meeting for a booked call
 * that didn't happen: it comes off the calendar and you pick the reason from a list.
 */
export function LogCallModal({
  lead,
  followUpId,
  meeting,
  open,
  onClose,
}: {
  lead: CallLead | null;
  followUpId?: string;
  meeting?: MeetingDto | null;
  open: boolean;
  onClose: () => void;
}) {
  const meetingName = meeting ? meetingTypeLabels[meeting.type].toLowerCase() : '';
  return (
    <Modal
      open={open && !!lead}
      onClose={onClose}
      title={
        meeting
          ? `The ${meetingName} didn’t happen`
          : lead
            ? `Log a call with ${lead.name}`
            : 'Log a call'
      }
      description={
        meeting
          ? 'Pick why, add notes, and when to follow up. The slot opens up again.'
          : 'What happened, and when to follow up next.'
      }
    >
      {open && lead && (
        <LogCallForm key={lead.id} {...{ lead, followUpId, meeting: meeting ?? null, onClose }} />
      )}
    </Modal>
  );
}

function LogCallForm({
  lead,
  followUpId,
  meeting,
  onClose,
}: {
  lead: CallLead;
  followUpId?: string;
  meeting: MeetingDto | null;
  onClose: () => void;
}) {
  const add = useAddActivity(lead.id);
  const move = useMoveLead();
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [body, setBody] = useState('');
  const [when, setWhen] = useState<When>(() => initialWhen('none'));
  const [channel, setChannel] = useState<FollowUpChannel>('call');
  const [giveUp, setGiveUp] = useState(false);

  const unanswered = !!outcome && unansweredOutcomes.includes(outcome);
  const attempt = unanswered ? lead.callAttempts + 1 : 0;
  const suggestGiveUp = attempt >= UNREACHABLE_AFTER_ATTEMPTS;

  const pick = (o: CallOutcome) => {
    setOutcome(o);
    const nextAttempt = unansweredOutcomes.includes(o) ? lead.callAttempts + 1 : 0;
    setWhen((w) => ({ ...w, choice: suggestedWhen(o, nextAttempt) }));
    setGiveUp(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!outcome) return;
    const dueAt = giveUp ? null : whenToIso(when);
    if (when.choice === 'custom' && !giveUp && !dueAt) return;
    add.mutate(
      {
        type: 'call',
        outcome,
        body,
        ...(followUpId && { followUpId }),
        ...(meeting && { meetingId: meeting.id }),
        ...(dueAt && { followUp: { dueAt, channel, note: body } }),
      },
      {
        onSuccess: () => {
          if (giveUp) {
            move.mutate({ id: lead.id, stage: 'lost', lostReason: 'unreachable' });
            toast.success('Call logged. Marked as lost: couldn’t reach them.');
          } else {
            const what = meeting ? 'Saved' : 'Call logged';
            toast.success(dueAt ? `${what}. Follow-up ${formatRelative(dueAt)}.` : what);
          }
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {meeting ? (
        <div>
          <Field label="Reason">
            {(p) => (
              <Select
                {...p}
                required
                value={outcome ?? ''}
                onChange={(e) => e.target.value && pick(e.target.value as CallOutcome)}
              >
                <option value="" disabled>
                  Pick a reason…
                </option>
                {missedCallReasons.map((o) => (
                  <option key={o} value={o}>
                    {callOutcomeLabels[o]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {unanswered && (
            <p className="mt-2 text-xs text-neutral-500">
              Attempt {attempt} with no answer{lead.callAttempts ? ' in a row' : ''}.
            </p>
          )}
        </div>
      ) : (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-neutral-800">What happened?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {callOutcomes.map((o) => (
              <button
                key={o}
                type="button"
                aria-pressed={outcome === o}
                onClick={() => pick(o)}
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors',
                  outcome === o
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-black/10 hover:border-black/25',
                )}
              >
                {callOutcomeLabels[o]}
              </button>
            ))}
          </div>
          {unanswered && (
            <p className="mt-2 text-xs text-neutral-500">
              Attempt {attempt} with no answer{lead.callAttempts ? ' in a row' : ''}.
            </p>
          )}
        </fieldset>
      )}

      <Field
        label="Notes"
        hint={
          outcome === 'other'
            ? 'Required: what happened.'
            : 'Optional: what they said, what to remember.'
        }
      >
        {(p) => (
          <Textarea
            {...p}
            rows={2}
            required={outcome === 'other'}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        )}
      </Field>

      {suggestGiveUp && (
        <label className="flex items-start gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={giveUp}
            onChange={(e) => setGiveUp(e.target.checked)}
          />
          <span>
            {attempt} tries with no answer. Stop trying and mark them as lost:{' '}
            <strong className="font-medium">Couldn&apos;t reach them</strong>.
          </span>
        </label>
      )}

      {!giveUp && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium text-neutral-800">Next follow-up</legend>
          <WhenPicker value={when} onChange={setWhen} />
          {when.choice !== 'none' && <ChannelPicker value={channel} onChange={setChannel} />}
        </fieldset>
      )}

      {add.isError && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorMessage(add.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!outcome} loading={add.isPending}>
          {meeting ? 'Save' : 'Log call'}
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Set or move a follow-up                                             */
/* ------------------------------------------------------------------ */

/** Adds a follow-up for a lead, or moves an existing one (pass followUp). */
export function FollowUpModal({
  leadId,
  leadName,
  followUp,
  open,
  onClose,
}: {
  leadId: string;
  leadName: string;
  followUp?: FollowUpDto | null;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={followUp ? 'Move the follow-up' : 'Set a follow-up'}
      description={`With ${leadName}. You get a reminder on your phone when it's due.`}
    >
      {open && <FollowUpForm {...{ leadId, followUp, onClose }} />}
    </Modal>
  );
}

function FollowUpForm({
  leadId,
  followUp,
  onClose,
}: {
  leadId: string;
  followUp?: FollowUpDto | null;
  onClose: () => void;
}) {
  const create = useCreateFollowUp(leadId);
  const update = useUpdateFollowUp();
  const [when, setWhen] = useState<When>(() => initialWhen('tomorrow'));
  const [channel, setChannel] = useState<FollowUpChannel>(followUp?.channel ?? 'call');
  const [note, setNote] = useState(followUp?.note ?? '');
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const dueAt = whenToIso(when);
    if (!dueAt) return;
    const done = () => {
      toast.success(`Follow-up ${formatRelative(dueAt)}`);
      onClose();
    };
    if (followUp) update.mutate({ id: followUp.id, dueAt, note }, { onSuccess: done });
    else create.mutate({ dueAt, channel, note }, { onSuccess: done });
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {!followUp && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-neutral-800">How</legend>
          <ChannelPicker value={channel} onChange={setChannel} />
        </fieldset>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">When</legend>
        <WhenPicker value={when} onChange={setWhen} allowNone={false} />
      </fieldset>
      <Field label="Note" hint="Optional, e.g. “Call after 4 PM, ask about the budget”.">
        {(p) => <Textarea {...p} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {followUp ? 'Move it' : 'Set follow-up'}
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Small displays                                                      */
/* ------------------------------------------------------------------ */

/** True if the time has passed. (A function, so components don't read the clock themselves.) */
const isPast = (iso: string) => new Date(iso).getTime() <= Date.now();

/** "Due in 2 hours", or red "Overdue · 3 hours ago". */
export function DueLabel({ dueAt, className }: { dueAt: string; className?: string }) {
  const overdue = isPast(dueAt);
  return (
    <span
      title={formatDateTime(dueAt)}
      className={cn(
        'inline-flex items-center gap-1 text-xs font-medium',
        overdue ? 'text-red-600' : 'text-neutral-600',
        className,
      )}
    >
      <AlarmClock className="size-3.5" aria-hidden />
      {overdue ? `Overdue · ${formatRelative(dueAt)}` : `Follow up ${formatRelative(dueAt)}`}
    </span>
  );
}

/**
 * A lead's next step at a glance: its follow-up (red when overdue), or an amber "No next step"
 * for an open lead with no meeting and no follow-up planned.
 */
export function NextStepHint({
  lead,
  className,
}: {
  lead: Pick<LeadDto, 'stage' | 'nextMeetingAt' | 'nextFollowUpAt'>;
  className?: string;
}) {
  if (lead.nextFollowUpAt) return <DueLabel dueAt={lead.nextFollowUpAt} className={className} />;
  if (lead.nextMeetingAt || !openStages.includes(lead.stage)) return null;
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-xs font-medium text-amber-700', className)}
    >
      <CircleAlert className="size-3.5" aria-hidden />
      No next step
    </span>
  );
}
