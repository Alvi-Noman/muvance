import { Handshake, PhoneCall } from 'lucide-react';
import { toast } from 'sonner';
import {
  callOutcomeLabels,
  followUpChannelLabels,
  meetingTypeLabels,
  type ActivityDto,
  type FollowUpDto,
  type LeadDto,
  type MeetingDto,
} from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useMe } from '@/features/auth/auth';
import { formatDateTime, formatRelative } from '@/lib/format';
import { DueLabel } from './FollowUpTools';
import { useUpdateFollowUp } from './leads-api';
import { PaymentBadge, RequalifiedBadge, StageBadge, TrackBadge } from './stage-badges';

/** Timeline entries worth reading to catch up: what was said and decided, not edits. */
const catchUpTypes = new Set(['note', 'call', 'meeting_booked', 'stage_changed', 'follow_up']);

/**
 * When a teammate hands you a lead: what you need to do, their note, and the story so far
 * (where it stands, the last calls and notes, the next meeting), so you can pick up where they
 * left off without reading the whole page.
 */
export function HandoffCard({
  lead,
  followUps,
  activities,
  meetings,
  onCall,
}: {
  lead: LeadDto;
  followUps: FollowUpDto[];
  activities: ActivityDto[];
  meetings: MeetingDto[];
  onCall: (f: FollowUpDto) => void;
}) {
  const { data: me } = useMe();
  const update = useUpdateFollowUp();
  const task = followUps.find(
    (f) =>
      f.status === 'open' && f.assignee?.id === me?.id && f.createdBy && f.createdBy.id !== me?.id,
  );
  if (!task) return null;

  const nextMeeting = meetings
    .filter((m) => m.status === 'scheduled' && Date.parse(m.endsAt) > Date.parse(task.createdAt))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const story = activities
    .filter((a) => catchUpTypes.has(a.type) && a.meta.followUpId !== task.id)
    .slice(0, 6);

  return (
    <Card className="mb-6 border-violet-200 bg-violet-50/60 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-violet-700 uppercase">
            <Handshake className="size-4" aria-hidden />
            Handed to you by {task.createdBy!.name} · {formatRelative(task.createdAt)}
          </p>
          <h2 className="mt-1.5 text-lg font-semibold text-neutral-950">
            {followUpChannelLabels[task.channel]}
          </h2>
          <DueLabel dueAt={task.dueAt} className="mt-1 text-sm" />
          {task.note && (
            <blockquote className="mt-3 border-l-2 border-violet-300 pl-3 text-sm whitespace-pre-line text-neutral-800">
              {task.note}
            </blockquote>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {task.channel === 'call' ? (
            <Button size="sm" onClick={() => onCall(task)}>
              <PhoneCall className="size-3.5" aria-hidden />
              Log call
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() =>
                update.mutate(
                  { id: task.id, status: 'done' },
                  { onSuccess: () => toast.success('Done') },
                )
              }
            >
              Mark done
            </Button>
          )}
        </div>
      </div>

      <div className="mt-5 border-t border-violet-200/70 pt-4">
        <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Catch up</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-neutral-700">
          <StageBadge stage={lead.stage} />
          {lead.track && <TrackBadge track={lead.track} />}
          {lead.requalifiedAt && lead.track === 'established' && <RequalifiedBadge />}
          {lead.track === 'early_stage' && <PaymentBadge status={lead.guideline.payment} />}
          <span className="text-neutral-500">
            {lead.lastCallOutcome
              ? `Last call: ${callOutcomeLabels[lead.lastCallOutcome]}`
              : 'No calls logged'}
            {lead.lastContactedAt ? ` · talked ${formatRelative(lead.lastContactedAt)}` : ''}
          </span>
        </div>
        {nextMeeting && (
          <p className="mt-2 text-sm text-neutral-700">
            <span className="font-medium">
              {meetingTypeLabels[nextMeeting.type]} {formatDateTime(nextMeeting.startsAt)}
            </span>
            {nextMeeting.notes ? ` · ${nextMeeting.notes}` : ''}
          </p>
        )}
        {lead.message && (
          <p className="mt-2 text-sm text-neutral-700">
            <span className="font-medium">Their note when they booked:</span> {lead.message}
          </p>
        )}
        {story.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {story.map((a) => (
              <li key={a.id} className="text-sm text-neutral-700">
                <span className="text-xs text-neutral-500">
                  {formatRelative(a.createdAt)}
                  {a.actor ? ` · ${a.actor.name}` : ''}
                </span>
                <br />
                {a.body}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
