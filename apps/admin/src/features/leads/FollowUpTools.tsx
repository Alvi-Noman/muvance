import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
  UNREACHABLE_AFTER_ATTEMPTS,
  callOutcomeLabels,
  callOutcomes,
  followUpChannelLabels,
  followUpChannels,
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
import { Field, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useMe } from '@/features/auth/auth';
import {
  useAddActivity,
  useAssignable,
  useCreateFollowUp,
  useMoveLead,
  useUpdateFollowUp,
} from './leads-api';
import { SlotPicker } from './SlotPicker';

/* ------------------------------------------------------------------ */
/* Picking when                                                        */
/* ------------------------------------------------------------------ */

const whenChoices = ['none', 'now', '2h', 'tomorrow', '3d', 'week', 'custom'] as const;
type WhenChoice = (typeof whenChoices)[number];

const whenLabels: Record<WhenChoice, string> = {
  none: 'No follow-up',
  now: 'Now',
  '2h': 'In 2 hours',
  tomorrow: 'Tomorrow 11 AM',
  '3d': 'In 3 days',
  week: 'Next week',
  custom: 'Pick a time',
};

type When = { choice: WhenChoice; at: string | null };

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
    case 'now':
      return new Date().toISOString();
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
    case 'custom':
      return when.at;
  }
}

function initialWhen(choice: WhenChoice): When {
  return { choice, at: null };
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
        <SlotPicker
          value={value.at}
          onChange={(at) => onChange({ ...value, at })}
          blockBooked={false}
        />
      )}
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
      className="sm:max-w-2xl"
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
        ...(dueAt && { followUp: { dueAt, note: body } }),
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

/**
 * A task on a lead: what to do, who does it, when. Give it to a teammate to hand the lead over:
 * they get an alert with its own sound, and the note tells them where things stand. Pass followUp
 * to move an existing one instead.
 */
export function FollowUpModal({
  leadId,
  leadName,
  followUp,
  assign,
  open,
  onClose,
}: {
  leadId: string;
  leadName: string;
  followUp?: FollowUpDto | null;
  /** Opened from "Assign": pre-picks the task the stage calls for. */
  assign?: { task: FollowUpChannel } | null;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={followUp ? 'Move the follow-up' : assign ? 'Assign to a teammate' : 'Set a follow-up'}
      description={
        assign
          ? `${leadName}. They get an alert now, and take over the lead.`
          : `With ${leadName}. A reminder comes to the phone when it's due.`
      }
      className="sm:max-w-2xl"
    >
      {open && <FollowUpForm {...{ leadId, followUp, assign: assign ?? null, onClose }} />}
    </Modal>
  );
}

function FollowUpForm({
  leadId,
  followUp,
  assign,
  onClose,
}: {
  leadId: string;
  followUp?: FollowUpDto | null;
  assign: { task: FollowUpChannel } | null;
  onClose: () => void;
}) {
  const { data: me } = useMe();
  const { data: team } = useAssignable();
  const create = useCreateFollowUp(leadId);
  const update = useUpdateFollowUp();
  const [when, setWhen] = useState<When>(() => initialWhen(assign ? 'now' : 'tomorrow'));
  const [task, setTask] = useState<FollowUpChannel>(assign?.task ?? followUp?.channel ?? 'call');
  const [picked, setAssigneeId] = useState('');
  // Yours by default; "Assign" makes you pick someone.
  const assigneeId = picked || (assign ? '' : (me?.id ?? ''));
  const [note, setNote] = useState(followUp?.note ?? '');
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;
  const handover = !!assigneeId && assigneeId !== me?.id;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const dueAt = whenToIso(when);
    if (!dueAt) return;
    if (followUp) {
      update.mutate(
        { id: followUp.id, dueAt, note },
        {
          onSuccess: () => {
            toast.success(`Moved to ${formatRelative(dueAt)}`);
            onClose();
          },
        },
      );
      return;
    }
    if (!assigneeId) return;
    create.mutate(
      { dueAt, channel: task, note, assigneeId },
      {
        onSuccess: (created) => {
          toast.success(
            handover
              ? `Assigned to ${created.assignee?.name ?? 'them'}. They’ve been alerted.`
              : `Follow-up ${formatRelative(dueAt)}`,
          );
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {!followUp && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What to do">
            {(p) => (
              <Select
                {...p}
                value={task}
                onChange={(e) => setTask(e.target.value as FollowUpChannel)}
              >
                {followUpChannels.map((c) => (
                  <option key={c} value={c}>
                    {followUpChannelLabels[c]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Who">
            {(p) => (
              <Select
                {...p}
                required
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="" disabled>
                  Pick a teammate…
                </option>
                {(team ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.id === me?.id ? `Me (${u.name})` : u.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">When</legend>
        <WhenPicker value={when} onChange={setWhen} allowNone={false} />
      </fieldset>
      <Field
        label={handover ? 'Handoff note' : 'Note'}
        hint={
          handover
            ? 'Where things stand and what they need to know, e.g. “Agreed to give access, send the request to his business manager”.'
            : 'Optional, e.g. “Call after 4 PM, ask about the budget”.'
        }
      >
        {(p) => (
          <Textarea
            {...p}
            rows={handover ? 3 : 2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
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
        <Button type="submit" loading={pending} disabled={!followUp && !assigneeId}>
          {followUp ? 'Move it' : handover ? 'Assign' : 'Set follow-up'}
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
