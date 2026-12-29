import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  ArrowRightLeft,
  CalendarCheck,
  CalendarPlus,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  KeyRound,
  PartyPopper,
  PencilLine,
  Phone,
  PhoneCall,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  disqualifiableStages,
  earlyStageStages,
  establishedStages,
  followUpChannelLabels,
  openStages,
  guidelinePaymentStatusLabels,
  leadStageLabels,
  leadTrackLabels,
  lostReasonLabels,
  meetingTypeLabels,
  paymentMethodLabels,
  salesChannelLabels,
  salesChannels,
  suggestedTask,
  type ActivityDto,
  type ActivityType,
  type FollowUpDto,
  type LeadDetailDto,
  type LeadDto,
  type LeadStage,
  type LostReason,
  type MeetingDto,
  type MeetingType,
  calculateRoas,
  partnerStatusLabels,
  partnerStatuses,
  type ProductDto,
  type SalesChannel,
  isWebsite,
  isWebsiteLead,
  WEBSITE_ERROR,
} from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, PageLoader } from '@/components/ui/misc';
import { Can } from '@/features/auth/RequireAuth';
import { useCan } from '@/features/auth/auth';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import {
  formatDate,
  formatDateTime,
  formatDay,
  formatMoney,
  formatRelative,
  formatTakaShort,
  formatTime,
  formatWhen,
  websiteUrl,
} from '@/lib/format';
import {
  useAddActivity,
  useDeleteLead,
  useGuidelinePayment,
  useLead,
  useUpdateFollowUp,
  useUpdateLead,
  useUpdateMeeting,
} from './leads-api';
import { useBackTo } from './back-link';
import { DueLabel, FollowUpModal, LogCallModal } from './FollowUpTools';
import { BriefButton } from './BriefButton';
import { HandoffCard } from './HandoffCard';
import { LeadPaymentsCard } from '@/features/accounts/LeadPaymentsCard';
import { LostReasonModal } from './LostReasonModal';
import {
  CopyGuidelineLinkButton,
  DisqualifyModal,
  GUIDELINE_URL,
  RecordPaymentModal,
} from './OnboardingModals';
import { ScheduleMeetingModal } from './ScheduleMeetingModal';
import {
  MeetingStatusBadge,
  MeetingTypeBadge,
  PaymentBadge,
  RequalifiedBadge,
  TrackBadge,
} from './stage-badges';
import { earlyStageSteps, establishedSteps, stageStyles } from './stages';
import { fromNumber, toNumber, useSyncedForm } from './use-synced-form';
import { ReferenceLink } from '@/features/website-leads/ReferenceLink';
import { WebsiteVisitsCard } from '@/features/recordings/WebsiteVisitsCard';

type LoseState = LostReason | 'pick' | null;

/** Which track's screens to show: its own, or the one its stage belongs to. */
const isEarlyStage = (lead: LeadDto) =>
  lead.track === 'early_stage' ||
  lead.stage === 'disqualified' ||
  earlyStageStages.includes(lead.stage);
const isEstablished = (lead: LeadDto) =>
  lead.track === 'established' || establishedStages.includes(lead.stage);

/** The meeting you'd most likely schedule next at each stage. */
function nextMeetingType(lead: LeadDto): MeetingType {
  if (isWebsiteLead(lead)) return 'webfolio';
  if (lead.stage === 'discovery_booked' || lead.stage === 'disqualified') return 'discovery';
  if (lead.stage === 'guideline_offered') return 'intake';
  if (lead.stage === 'intake_booked' || lead.stage === 'guideline_prep') return 'presentation';
  if (lead.stage === 'presentation_booked') return 'presentation';
  return 'proposal';
}

export function LeadDetailPage() {
  const { id = '' } = useParams();
  const { data, isPending, error } = useLead(id);
  const [schedule, setSchedule] = useState<MeetingType | null>(null);
  const [losing, setLosing] = useState<LoseState>(null);
  const [disqualifying, setDisqualifying] = useState(false);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [loggingCall, setLoggingCall] = useState<{
    followUpId?: string;
    meeting?: MeetingDto;
  } | null>(null);
  const [followUpFor, setFollowUpFor] = useState<FollowUpDto | 'new' | 'assign' | null>(null);
  const [params, setParams] = useSearchParams();
  const back = useBackTo();

  if (isPending) return <PageLoader />;
  if (error || !data) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
      <EmptyState
        title={notFound ? 'Lead not found' : "Couldn't load this lead"}
        description={notFound ? 'It may have been deleted.' : 'Please try again.'}
        action={
          <Link to={back.path} className="text-sm font-medium underline-offset-4 hover:underline">
            Back to {back.label.toLowerCase()}
          </Link>
        }
      />
    );
  }

  const { lead, meetings, activities, followUps } = data;
  const early = isEarlyStage(lead);
  // A 10k Website lead only needs the call, the payment and the notes.
  const websiteOnly = isWebsiteLead(lead);
  return (
    <>
      <LeadHeader
        lead={lead}
        back={back}
        onLose={() => setLosing('pick')}
        onDisqualify={() => setDisqualifying(true)}
        onLogCall={() => setLoggingCall({})}
        onAssign={() => setFollowUpFor('assign')}
        detail={data}
      />
      <HandoffCard
        lead={lead}
        followUps={followUps}
        activities={activities}
        meetings={meetings}
        onCall={(f) => setLoggingCall({ followUpId: f.id })}
      />
      <NextStep
        lead={lead}
        meetings={meetings}
        onSchedule={setSchedule}
        onLose={(reason) => setLosing(reason ?? 'pick')}
        onDisqualify={() => setDisqualifying(true)}
        onRecordPayment={() => setRecordingPayment(true)}
        onLogCall={() => setLoggingCall({})}
        onMissed={(meeting) => setLoggingCall({ meeting })}
      />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {early && <GuidelineCard lead={lead} onRecordPayment={() => setRecordingPayment(true)} />}
          {!early && !websiteOnly && isEstablished(lead) && lead.stage !== 'discovery_done' && (
            <TrialCard lead={lead} />
          )}
          {!websiteOnly && <DiscoveryCard lead={lead} />}
          {!early && !websiteOnly && <OfferCard lead={lead} />}
          <Can permission="leads:write">
            <ActivityComposer leadId={lead.id} onLogCall={() => setLoggingCall({})} />
          </Can>
          <Timeline activities={activities} />
        </div>
        <div className="space-y-6">
          <FollowUpsCard
            lead={lead}
            followUps={followUps}
            onAdd={() => setFollowUpFor('new')}
            onMove={setFollowUpFor}
            onCall={(f) => setLoggingCall({ followUpId: f.id })}
          />
          <MeetingsCard
            meetings={meetings}
            onSchedule={() => setSchedule(nextMeetingType(lead))}
            onMissed={(meeting) => setLoggingCall({ meeting })}
          />
          <ContactCard lead={lead} />
          <LeadPaymentsCard lead={lead} />
          <WebsiteVisitsCard leadId={lead.id} />
        </div>
      </div>

      <ScheduleMeetingModal
        leadId={lead.id}
        leadName={lead.name}
        open={!!schedule}
        defaultType={schedule ?? 'proposal'}
        fromRequalify={lead.stage === 'disqualified'}
        onClose={() => setSchedule(null)}
      />
      <LogCallModal
        lead={lead}
        followUpId={loggingCall?.followUpId}
        meeting={loggingCall?.meeting}
        open={!!loggingCall}
        onClose={() => setLoggingCall(null)}
      />
      <FollowUpModal
        leadId={lead.id}
        leadName={lead.name}
        followUp={followUpFor === 'new' || followUpFor === 'assign' ? null : followUpFor}
        assign={
          followUpFor === 'assign'
            ? { task: suggestedTask(lead.stage, !!lead.nextMeetingAt) }
            : null
        }
        open={!!followUpFor}
        onClose={() => setFollowUpFor(null)}
      />
      <LoseLead lead={lead} state={losing} onClose={() => setLosing(null)} />
      <DisqualifyLead
        lead={lead}
        // Arriving from the notification's Disqualify button opens the dialog straight away.
        open={
          disqualifying ||
          (params.get('disqualify') === '1' && disqualifiableStages.includes(lead.stage))
        }
        onClose={() => {
          setDisqualifying(false);
          if (params.has('disqualify')) setParams({}, { replace: true });
        }}
      />
      <RecordPaymentModal
        lead={lead}
        open={recordingPayment}
        onClose={() => setRecordingPayment(false)}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

/** The stage picker, grouped by track. */
const stageGroups: { label: string; stages: LeadStage[] }[] = [
  { label: 'Start', stages: ['discovery_booked', 'website_lead', 'disqualified'] },
  { label: leadTrackLabels.established, stages: [...establishedStages] },
  { label: leadTrackLabels.early_stage, stages: [...earlyStageStages] },
  { label: 'Closed', stages: ['lost'] },
];

function LeadHeader({
  lead,
  back,
  onLose,
  onDisqualify,
  onLogCall,
  onAssign,
  detail,
}: {
  lead: LeadDto;
  back: { path: string; label: string };
  onLose: () => void;
  onDisqualify: () => void;
  onLogCall: () => void;
  onAssign: () => void;
  detail: LeadDetailDto;
}) {
  const navigate = useNavigate();
  const canWrite = useCan('leads:write');
  const update = useUpdateLead(lead.id);
  const remove = useDeleteLead();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const website = websiteUrl(lead.website);

  const changeStage = (stage: LeadStage) => {
    if (stage === 'lost') return onLose();
    if (stage === 'disqualified') return onDisqualify();
    update.mutate({ stage }, { onSuccess: () => toast.success('Stage updated') });
  };

  return (
    <div className="mb-6">
      <Link
        to={back.path}
        className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-neutral-900"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {back.label}
      </Link>
      <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-3 font-serif text-4xl leading-none tracking-tight sm:text-5xl">
            {lead.name}
            {lead.track && <TrackBadge track={lead.track} className="font-sans" />}
            {lead.requalifiedAt && lead.track === 'established' && (
              <RequalifiedBadge className="font-sans" />
            )}
            {lead.track === 'early_stage' && (
              <PaymentBadge status={lead.guideline.payment} className="font-sans" />
            )}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-neutral-600">
            {lead.businessName && (
              <span className="font-medium text-neutral-800">{lead.businessName}</span>
            )}
            <a
              href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
              className="inline-flex items-center gap-1.5 hover:text-neutral-950"
            >
              <Phone className="size-3.5" aria-hidden />
              {lead.phone}
            </a>
            {website && (
              <a
                href={website}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-neutral-950"
              >
                {lead.website}
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            )}
            <span className="text-neutral-400">
              {lead.source === 'website'
                ? 'Booked on the website'
                : lead.source === 'guideline'
                  ? 'Came from the guideline checkout'
                  : lead.source === 'webfolio'
                    ? 'Booked on Webfolio'
                    : 'Added manually'}{' '}
              · {formatRelative(lead.createdAt)}
            </span>
            {lead.webfolio && (
              <span className="inline-flex max-w-full items-center gap-1.5">
                <span className="shrink-0 text-neutral-400">Reference website:</span>
                {lead.webfolio.reference ? (
                  <ReferenceLink reference={lead.webfolio.reference} />
                ) : (
                  'none given'
                )}
              </span>
            )}
            {lead.assignee && (
              <span className="text-neutral-500">
                Owner: <span className="font-medium text-neutral-800">{lead.assignee.name}</span>
              </span>
            )}
            {(lead.lastCallOutcome || lead.lastContactedAt) && (
              <span className="text-neutral-400">
                {lead.lastContactedAt
                  ? `Last talked ${formatRelative(lead.lastContactedAt)}`
                  : 'Not reached yet'}
                {lead.callAttempts > 0 &&
                  ` · ${lead.callAttempts} unanswered call${lead.callAttempts > 1 ? 's' : ''}`}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BriefButton detail={detail} />
          {canWrite && (
            <>
              <Button onClick={onLogCall}>
                <PhoneCall className="size-4" aria-hidden />
                Log a call
              </Button>
              <Button variant="secondary" onClick={onAssign}>
                <UserPlus className="size-4" aria-hidden />
                Assign
              </Button>
            </>
          )}
          <div className="relative">
            <span
              aria-hidden
              className={cn(
                'pointer-events-none absolute top-1/2 left-3 size-2 -translate-y-1/2 rounded-full',
                stageStyles[lead.stage].dot,
              )}
            />
            <select
              aria-label="Stage"
              disabled={!canWrite}
              value={lead.stage}
              onChange={(e) => changeStage(e.target.value as LeadStage)}
              className="h-10 cursor-pointer appearance-none rounded-xl border border-black/10 bg-white pr-4 pl-7 text-sm font-medium disabled:cursor-default"
            >
              {stageGroups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.stages.map((stage) => (
                    <option key={stage} value={stage}>
                      {leadStageLabels[stage]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          {canWrite && disqualifiableStages.includes(lead.stage) && (
            <Button variant="danger" onClick={onDisqualify}>
              <UserX className="size-4" aria-hidden />
              Requalify
            </Button>
          )}
          <Can permission="leads:delete">
            <Button
              variant="danger-ghost"
              size="icon"
              aria-label="Delete lead"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="size-4" />
            </Button>
          </Can>
        </div>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this lead?"
        description="This also deletes its meetings and timeline, and can't be undone. To close a lead normally, mark it as lost instead."
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(lead.id, {
                onSuccess: () => {
                  toast.success('Lead deleted');
                  navigate('/leads', { replace: true });
                },
              })
            }
          >
            Delete lead
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function LoseLead({
  lead,
  state,
  onClose,
}: {
  lead: LeadDto;
  state: LoseState;
  onClose: () => void;
}) {
  const update = useUpdateLead(lead.id);
  return (
    <LostReasonModal
      open={!!state}
      onClose={onClose}
      defaultReason={state && state !== 'pick' ? state : undefined}
      loading={update.isPending}
      onConfirm={(lostReason, lostNote) =>
        update.mutate(
          { stage: 'lost', lostReason, lostNote },
          {
            onSuccess: () => {
              toast.success('Marked as lost');
              onClose();
            },
          },
        )
      }
    />
  );
}

function DisqualifyLead({
  lead,
  open,
  onClose,
}: {
  lead: LeadDto;
  open: boolean;
  onClose: () => void;
}) {
  const update = useUpdateLead(lead.id);
  return (
    <DisqualifyModal
      lead={lead}
      open={open}
      onClose={onClose}
      loading={update.isPending}
      onConfirm={(note) =>
        update.mutate(
          { stage: 'disqualified', ...(note && { disqualifyNote: note }) },
          {
            onSuccess: () => {
              toast.success(
                lead.nextMeetingAt
                  ? 'Moved to requalify. Their time is open again.'
                  : 'Moved to requalify',
              );
              onClose();
            },
          },
        )
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* Next step: guides you through the process                           */
/* ------------------------------------------------------------------ */

const taka = (n: number) => `৳${n.toLocaleString('en-US')}`;

function NextStep({
  lead,
  meetings,
  onSchedule,
  onLose,
  onDisqualify,
  onRecordPayment,
  onLogCall,
  onMissed,
}: {
  lead: LeadDto;
  meetings: MeetingDto[];
  onSchedule: (type: MeetingType) => void;
  onLose: (reason?: LostReason) => void;
  onDisqualify: () => void;
  onRecordPayment: () => void;
  onLogCall: () => void;
  onMissed: (meeting: MeetingDto) => void;
}) {
  const canWrite = useCan('leads:write');
  const update = useUpdateLead(lead.id);
  const updateMeeting = useUpdateMeeting();
  const pay = useGuidelinePayment(lead.id);
  // Read the clock once (for "day N of the test"), not on every render.
  const [now] = useState(() => Date.now());
  const upcoming = (type: MeetingType) =>
    meetings
      .filter((m) => m.type === type && m.status === 'scheduled')
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
  const missed = (type: MeetingType) =>
    !upcoming(type) && meetings.some((m) => m.type === type && m.status === 'no_show');
  const discovery = upcoming('discovery');
  const proposal = upcoming('proposal');
  const intake = upcoming('intake');
  const presentation = upcoming('presentation');
  const websiteCall = upcoming('webfolio');
  const { guideline, trial } = lead;
  const paid = guideline.payment === 'paid';

  const move = (stage: LeadStage, message: string) =>
    update.mutate({ stage }, { onSuccess: () => toast.success(message) });
  const finish = (meeting: MeetingDto | undefined) => {
    if (meeting) updateMeeting.mutate({ id: meeting.id, status: 'completed' });
  };
  const setPayment = (status: 'paid' | 'pay_later' | 'unpaid', message: string) =>
    pay.mutate({ status }, { onSuccess: () => toast.success(message) });

  /** "Mark done", and "Didn't happen" (reason, notes, follow-up) for a scheduled meeting. */
  const meetingActions = (meeting: MeetingDto, doneLabel: string, doneMessage: string) => (
    <>
      <Button
        onClick={() =>
          updateMeeting.mutate(
            { id: meeting.id, status: 'completed' },
            { onSuccess: () => toast.success(doneMessage) },
          )
        }
      >
        {doneLabel}
      </Button>
      <Button variant="secondary" onClick={() => onMissed(meeting)}>
        Didn&apos;t happen
      </Button>
    </>
  );
  const at = (m: MeetingDto) => `${formatWhen(m.startsAt)} at ${formatTime(m.startsAt)}`;

  let title: ReactNode;
  let body: ReactNode = null;
  let actions: ReactNode = null;

  switch (lead.stage) {
    /* ---------------- Start ---------------- */
    case 'discovery_booked':
      if (discovery) {
        title = `Discovery call ${at(discovery)}`;
        body =
          'After the call, mark it done and fill in the discovery form. New business or very low revenue? Requalify them now to free the slot, and call them back.';
        actions = (
          <>
            {meetingActions(discovery, 'Mark call done', 'Discovery call done')}
            <Button variant="ghost" onClick={onDisqualify}>
              Requalify
            </Button>
          </>
        );
      } else {
        const missedIt = missed('discovery');
        title = missedIt ? 'They missed the discovery call' : 'No discovery call scheduled';
        body = missedIt
          ? 'They can rebook on the website (the lead stays open), or you can schedule a call yourself.'
          : 'Schedule the discovery call, or mark the lead as lost.';
        actions = (
          <>
            <Button onClick={() => onSchedule('discovery')}>Schedule discovery call</Button>
            <Button variant="secondary" onClick={() => onLose(missedIt ? 'no_show' : undefined)}>
              Mark as lost
            </Button>
          </>
        );
      }
      break;
    case 'website_lead':
      title = websiteCall
        ? `10k Website call ${at(websiteCall)}`
        : missed('webfolio')
          ? 'They missed the website call'
          : 'Do they want the website?';
      body = websiteCall
        ? 'Talk about their business and the website they like, then record their answer.'
        : 'Record their answer, or schedule another call.';
      actions = (
        <>
          <Button
            className="bg-emerald-600 hover:bg-emerald-500"
            onClick={() => {
              finish(websiteCall);
              move('won', 'Website sold! They’re now a client');
            }}
          >
            They said yes
          </Button>
          {websiteCall ? (
            <Button variant="secondary" onClick={() => onMissed(websiteCall)}>
              Didn&apos;t happen
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => onSchedule('webfolio')}>
              <CalendarPlus className="size-4" aria-hidden />
              Schedule a call
            </Button>
          )}
          <Button variant="ghost" onClick={() => onLose('not_interested')}>
            Not interested
          </Button>
        </>
      );
      break;
    case 'disqualified':
      title = 'Call them back: established business or new business?';
      body = (
        <>
          Moved to requalify{lead.disqualifiedAt ? ` ${formatRelative(lead.disqualifiedAt)}` : ''}.{' '}
          <strong className="font-medium text-neutral-700">Established</strong> (already selling):
          book a new call, then get ad account access and run a few days of test campaigns.{' '}
          <strong className="font-medium text-neutral-700">New business</strong>: offer the{' '}
          {taka(guideline.amount)} Growth Guideline.
        </>
      );
      actions = (
        <>
          <Button onClick={() => onSchedule('discovery')}>
            <CalendarPlus className="size-4" aria-hidden />
            Established: schedule a call
          </Button>
          <Button
            variant="secondary"
            onClick={() => move('guideline_offered', 'Guideline offered. Send them the link.')}
          >
            New business: offer guideline
          </Button>
          <Button variant="secondary" onClick={onLogCall}>
            <PhoneCall className="size-4" aria-hidden />
            No answer? Log the call
          </Button>
          <Button variant="ghost" onClick={() => onLose('not_interested')}>
            Not interested
          </Button>
        </>
      );
      break;

    /* ---------------- Established track ---------------- */
    case 'discovery_done':
      title = 'Fill in the discovery form. Does the product have potential?';
      body =
        'If it does, ask for access to their ad account so you can run a few days of test campaigns.';
      actions = (
        <>
          <Button onClick={() => move('ad_access', 'Next: get ad account access')}>
            <KeyRound className="size-4" aria-hidden />
            Next: ad account access
          </Button>
          <Button variant="secondary" onClick={onDisqualify}>
            It&apos;s a new business
          </Button>
          <Button variant="ghost" onClick={() => onLose('not_a_fit')}>
            Not a fit
          </Button>
        </>
      );
      break;
    case 'ad_access':
      title = trial.adAccess ? 'Ad account access: done' : 'Ad account access: not yet';
      body = trial.adAccess
        ? `Received ${trial.adAccessAt ? formatRelative(trial.adAccessAt) : ''}. Start the test campaigns.`
        : 'Ask them to add Muvance as a partner in their Meta Business Manager, then mark it done.';
      actions = trial.adAccess ? (
        <Button
          onClick={() =>
            update.mutate(
              {
                stage: 'test_running',
                trial: { startDate: trial.startDate ?? new Date().toISOString().slice(0, 10) },
              },
              { onSuccess: () => toast.success('Test campaign started') },
            )
          }
        >
          Start test campaign
        </Button>
      ) : (
        <Button
          onClick={() =>
            update.mutate(
              { trial: { adAccess: true } },
              { onSuccess: () => toast.success('Ad account access: done') },
            )
          }
        >
          <CircleCheck className="size-4" aria-hidden />
          Access received
        </Button>
      );
      break;
    case 'test_running': {
      const day =
        trial.startDate &&
        Math.floor((now - Date.parse(`${trial.startDate}T00:00:00`)) / 86_400_000) + 1;
      title =
        day && day > 0
          ? `Test campaign: day ${day}${trial.days ? ` of ${trial.days}` : ''}`
          : 'Test campaign running';
      body =
        'Write what the test shows in the Test campaign section. If the product has potential, send it to the team to agree the offer.';
      actions = (
        <>
          <Button onClick={() => move('team_review', 'Sent to team review')}>
            Results are in: team review
          </Button>
          <Button variant="secondary" onClick={() => onLose('no_potential')}>
            No potential
          </Button>
        </>
      );
      break;
    }
    case 'team_review':
      title = 'Agree the offer with the team';
      body =
        'Look at the test results, set the sales target and your percentage in the Offer section, then schedule the offer meeting.';
      actions = (
        <>
          <Button onClick={() => onSchedule('proposal')}>
            <CalendarPlus className="size-4" aria-hidden />
            Schedule offer meeting
          </Button>
          <Button variant="secondary" onClick={() => onLose('not_pitched')}>
            Don&apos;t pitch
          </Button>
        </>
      );
      break;
    case 'proposal_booked':
      title = proposal ? `Offer meeting ${at(proposal)}` : 'Record their answer';
      body = proposal
        ? 'After the meeting, record their answer.'
        : 'Did they say yes to the offer?';
      actions = (
        <>
          <Button
            className="bg-emerald-600 hover:bg-emerald-500"
            onClick={() => {
              finish(proposal);
              move('won', 'Onboarded! They’re now a client');
            }}
          >
            They said yes: onboard
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              finish(proposal);
              onLose('declined_offer');
            }}
          >
            They said no
          </Button>
          {!proposal && (
            <Button variant="ghost" onClick={() => onSchedule('proposal')}>
              Reschedule
            </Button>
          )}
        </>
      );
      break;
    case 'won':
      title = (
        <span className="inline-flex items-center gap-2">
          <PartyPopper className="size-5 text-emerald-600" aria-hidden />
          {isWebsiteLead(lead) ? 'Website sold' : 'Onboarded'}{' '}
          {lead.decidedAt ? `on ${formatDate(lead.decidedAt)}` : 'recently'}
        </span>
      );
      body = isWebsiteLead(lead)
        ? 'Their 10k website is ours to build.'
        : lead.offer.salesTarget != null || lead.offer.commissionPercent != null
          ? `Sales target ${lead.offer.salesTarget != null ? `${formatMoney(lead.offer.salesTarget)}/month` : 'not set'} · ${lead.offer.commissionPercent ?? '–'}% of sales.`
          : 'Add the agreed sales target and percentage in the Offer section.';
      break;

    /* ---------------- Early-stage track ---------------- */
    case 'guideline_offered':
      if (guideline.payment === 'claimed') {
        title = `They say they paid ${taka(guideline.amount)}${guideline.method ? ` by ${paymentMethodLabels[guideline.method]}` : ''}`;
        body = `From ${guideline.senderNumber || 'an unknown number'}, transaction ${guideline.reference || 'not given'}. Check it arrived, then confirm.`;
        actions = (
          <>
            <Button onClick={() => setPayment('paid', 'Payment confirmed')}>
              <CircleCheck className="size-4" aria-hidden />
              Confirm payment
            </Button>
            <Button
              variant="secondary"
              onClick={() => setPayment('unpaid', 'Marked as not received')}
            >
              Not received
            </Button>
          </>
        );
      } else {
        // Paying first is optional: the intake can be booked either way; the badge shows which.
        title = 'Schedule the intake meeting';
        body = paid ? (
          'Paid. In the intake meeting they tell you about their business. (They may already pick a time on the checkout page.)'
        ) : (
          <>
            {guideline.checkoutStartedAt
              ? `Not paid yet (they opened the checkout ${formatRelative(guideline.checkoutStartedAt)} but didn’t pay).`
              : 'Not paid yet.'}{' '}
            Paying first is optional: book the intake now, or send them the payment link (
            {GUIDELINE_URL.replace('https://', '')}) and they pick a time themselves after paying.
            Record the payment whenever it comes in.
          </>
        );
        actions = (
          <>
            <Button onClick={() => onSchedule('intake')}>
              <CalendarPlus className="size-4" aria-hidden />
              Schedule intake meeting
            </Button>
            {!paid && <CopyGuidelineLinkButton />}
            {!paid && (
              <Button variant="secondary" onClick={onRecordPayment}>
                Record payment
              </Button>
            )}
            <Button variant="ghost" onClick={() => onLose('not_interested')}>
              Not interested
            </Button>
          </>
        );
      }
      break;
    case 'intake_booked':
      if (intake) {
        title = `Intake meeting ${at(intake)}`;
        body =
          'They tell you about their business: products, prices, customers and goals. Note it in the discovery form.';
        actions = meetingActions(intake, 'Intake done', 'Intake done. Now prepare the guideline.');
      } else {
        title = missed('intake') ? 'They missed the intake meeting' : 'No intake meeting scheduled';
        body = 'Schedule the intake meeting, or mark it done if it already happened.';
        actions = (
          <>
            <Button onClick={() => onSchedule('intake')}>Schedule intake meeting</Button>
            <Button variant="secondary" onClick={() => move('guideline_prep', 'Intake done')}>
              Intake done
            </Button>
          </>
        );
      }
      break;
    case 'guideline_prep':
      title = 'Prepare their growth guideline';
      body =
        'Take a few days to put the guideline and presentation together, then schedule the presentation.';
      actions = (
        <Button onClick={() => onSchedule('presentation')}>
          <CalendarPlus className="size-4" aria-hidden />
          Schedule presentation
        </Button>
      );
      break;
    case 'presentation_booked':
      title = presentation ? `Presentation ${at(presentation)}` : 'Present the guideline';
      body = paid
        ? 'Present the guideline. After the meeting, mark it done.'
        : `They still need to pay ${taka(guideline.amount)} (${guidelinePaymentStatusLabels[guideline.payment].toLowerCase()}). Collect it after the presentation.`;
      actions = presentation ? (
        meetingActions(presentation, 'Presentation done', 'Guideline delivered')
      ) : (
        <>
          <Button onClick={() => move('guideline_delivered', 'Guideline delivered')}>
            Presentation done
          </Button>
          <Button variant="secondary" onClick={() => onSchedule('presentation')}>
            Reschedule
          </Button>
        </>
      );
      break;
    case 'guideline_delivered':
      title = (
        <span className="inline-flex items-center gap-2">
          <PartyPopper className="size-5 text-emerald-600" aria-hidden />
          Guideline delivered
          {guideline.deliveredAt ? ` on ${formatDate(guideline.deliveredAt)}` : ''}
        </span>
      );
      body = paid
        ? `Paid ${taka(guideline.amount)}. When the business grows, it can move to the established track.`
        : `Payment due: ${taka(guideline.amount)}.`;
      actions = !paid && (
        <Button onClick={onRecordPayment}>
          <CircleCheck className="size-4" aria-hidden />
          Record payment
        </Button>
      );
      break;

    case 'lost':
      title = `Lost: ${lead.lostReason ? lostReasonLabels[lead.lostReason] : 'no reason given'}`;
      body = (
        <>
          {lead.lostNote && <>“{lead.lostNote}” · </>}
          {lead.decidedAt && `${formatDate(lead.decidedAt)}. `}
          If they book again on the website, the lead re-opens automatically.
        </>
      );
      actions = (
        <Button
          variant="ghost"
          onClick={() =>
            move(isWebsiteLead(lead) ? 'website_lead' : 'discovery_booked', 'Lead re-opened')
          }
        >
          Re-open lead
        </Button>
      );
      break;
  }

  const steps = isEarlyStage(lead) ? earlyStageSteps : establishedSteps;
  const current = steps.findIndex((s) => s.stage === lead.stage);
  const done = lead.stage === 'won' || lead.stage === 'guideline_delivered';

  return (
    <Card
      className={cn(
        'overflow-hidden',
        done && 'border-emerald-200',
        lead.stage === 'lost' && 'bg-neutral-50',
      )}
    >
      {lead.stage !== 'lost' && !isWebsiteLead(lead) && (
        <ol className="flex border-b border-black/[0.06]" aria-label="Progress">
          {steps.map((step, i) => (
            <li
              key={step.stage}
              aria-current={i === current ? 'step' : undefined}
              className={cn(
                'flex-1 border-r border-black/[0.06] px-2 py-2.5 text-center text-xs font-medium last:border-r-0',
                i < current && 'bg-neutral-950/[0.03] text-neutral-500',
                i === current &&
                  (done ? 'bg-emerald-50 text-emerald-800' : 'bg-neutral-950 text-white'),
                i > current && 'text-neutral-400',
              )}
            >
              <span className="hidden sm:inline">{step.label}</span>
              <span className="sm:hidden">{i + 1}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.12em] text-neutral-400 uppercase">
            {done || lead.stage === 'lost' ? 'Outcome' : 'Next step'}
          </p>
          <p className="mt-1 font-semibold">{title}</p>
          {body && <p className="mt-1 text-sm text-neutral-500">{body}</p>}
        </div>
        {canWrite && actions && (
          <div className="flex shrink-0 flex-wrap gap-2 sm:max-w-[55%] sm:justify-end">
            {actions}
          </div>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Test campaign (established) and guideline payment (early-stage)     */
/* ------------------------------------------------------------------ */

function TrialCard({ lead }: { lead: LeadDto }) {
  const canWrite = useCan('leads:write');
  const update = useUpdateLead(lead.id);
  const form = useSyncedForm({
    startDate: lead.trial.startDate ?? '',
    days: fromNumber(lead.trial.days),
    budget: fromNumber(lead.trial.budget),
    results: lead.trial.results,
  });
  const v = form.values;

  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      {
        trial: {
          startDate: v.startDate || null,
          days: toNumber(v.days),
          budget: toNumber(v.budget),
          results: v.results,
        },
      },
      { onSuccess: () => toast.success('Test campaign saved') },
    );
  };

  return (
    <Card>
      <CardHeader
        title="Test campaign"
        description="A few days of ads in their account, to see if the product has potential before the offer."
      />
      <div className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-5 py-4">
        <div>
          <p className="text-sm font-medium text-neutral-800">Ad account access</p>
          <p className="text-xs text-neutral-500">
            {lead.trial.adAccess
              ? `Done${lead.trial.adAccessAt ? ` · ${formatDateTime(lead.trial.adAccessAt)}` : ''}`
              : 'Not yet'}
          </p>
        </div>
        <div
          role="group"
          aria-label="Ad account access"
          className="inline-flex rounded-xl border border-black/10 p-1"
        >
          {[
            { label: 'Not yet', value: false },
            { label: 'Done', value: true },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              disabled={!canWrite}
              aria-pressed={lead.trial.adAccess === o.value}
              onClick={() =>
                lead.trial.adAccess !== o.value && update.mutate({ trial: { adAccess: o.value } })
              }
              className={cn(
                'rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors',
                lead.trial.adAccess === o.value
                  ? o.value
                    ? 'bg-emerald-600 text-white'
                    : 'bg-neutral-950 text-white'
                  : 'text-neutral-500 hover:text-neutral-900',
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <form onSubmit={save} className="space-y-4 p-5">
        <fieldset disabled={!canWrite} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Started on">
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  value={v.startDate}
                  onChange={(e) => form.set('startDate', e.target.value)}
                />
              )}
            </Field>
            <Field label="Run for">
              {(p) => (
                <SuffixInput
                  {...p}
                  suffix="days"
                  className="pr-14"
                  type="number"
                  min={1}
                  max={60}
                  inputMode="numeric"
                  value={v.days}
                  onChange={(e) => form.set('days', e.target.value)}
                />
              )}
            </Field>
            <MoneyField
              label="Test budget"
              value={v.budget}
              onChange={(x) => form.set('budget', x)}
            />
          </div>
          <Field
            label="What the test showed"
            hint="Spend, orders, cost per purchase, ROAS, and what you think of the product."
          >
            {(p) => (
              <Textarea
                {...p}
                rows={3}
                value={v.results}
                onChange={(e) => form.set('results', e.target.value)}
              />
            )}
          </Field>
        </fieldset>
        {canWrite && (
          <SaveBar
            dirty={form.dirty}
            onReset={form.reset}
            loading={update.isPending}
            label="Save test campaign"
          />
        )}
      </form>
    </Card>
  );
}

function GuidelineCard({ lead, onRecordPayment }: { lead: LeadDto; onRecordPayment: () => void }) {
  const canWrite = useCan('leads:write');
  const pay = useGuidelinePayment(lead.id);
  const { guideline: g } = lead;
  const rows: [string, ReactNode][] = [
    ['Amount', taka(g.amount)],
    ['Status', <PaymentBadge key="s" status={g.payment} />],
  ];
  if (g.method) rows.push(['Paid by', paymentMethodLabels[g.method]]);
  if (g.senderNumber) rows.push(['From', g.senderNumber]);
  if (g.reference) rows.push(['Transaction', g.reference]);
  if (g.paidAt) rows.push(['Confirmed', formatDateTime(g.paidAt)]);
  if (g.checkoutStartedAt) rows.push(['Opened checkout', formatDateTime(g.checkoutStartedAt)]);

  return (
    <Card>
      <CardHeader
        title="Growth Guideline"
        description="For early-stage businesses: a guideline on how to grow over the next few months."
        action={canWrite && g.payment !== 'paid' && <CopyGuidelineLinkButton />}
      />
      <dl className="grid gap-x-6 gap-y-3 px-5 pb-5 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3">
            <dt className="text-neutral-500">{label}</dt>
            <dd className="text-right font-medium text-neutral-900">{value}</dd>
          </div>
        ))}
      </dl>
      {canWrite && g.payment !== 'paid' && (
        <div className="flex flex-wrap gap-2 border-t border-black/[0.06] px-5 py-4">
          {g.payment === 'claimed' ? (
            <Button size="sm" onClick={() => pay.mutate({ status: 'paid' })}>
              Confirm payment
            </Button>
          ) : (
            <Button size="sm" onClick={onRecordPayment}>
              Record payment
            </Button>
          )}
          {g.payment !== 'pay_later' && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                pay.mutate(
                  { status: 'pay_later' },
                  { onSuccess: () => toast.success('They pay after the presentation') },
                )
              }
            >
              Pay after presentation
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Discovery form & offer                                              */
/* ------------------------------------------------------------------ */

function MoneyField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const n = toNumber(value);
  const auto = n != null && !Number.isNaN(n) && n > 0 ? `= ${formatTakaShort(n)} taka` : undefined;
  return (
    <Field label={label} hint={hint ?? auto}>
      {(p) => (
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-neutral-400">
            ৳
          </span>
          <Input
            {...p}
            type="number"
            min={0}
            inputMode="numeric"
            className="pl-8"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      )}
    </Field>
  );
}

function SuffixInput({ suffix, ...props }: ComponentProps<typeof Input> & { suffix: string }) {
  return (
    <div className="relative">
      <Input {...props} className="pr-9" />
      <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm text-neutral-400">
        {suffix}
      </span>
    </div>
  );
}

function SaveBar({
  dirty,
  onReset,
  loading,
  label = 'Save',
}: {
  dirty: boolean;
  onReset: () => void;
  loading: boolean;
  label?: string;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      {dirty && <span className="mr-auto text-xs text-amber-700">Unsaved changes</span>}
      {dirty && (
        <Button variant="ghost" onClick={onReset}>
          Discard
        </Button>
      )}
      <Button type="submit" disabled={!dirty} loading={loading}>
        {label}
      </Button>
    </div>
  );
}

type ProductRow = { name: string; purchasePrice: string; sellingPrice: string };
const emptyProduct: ProductRow = { name: '', purchasePrice: '', sellingPrice: '' };

const toProductRows = (products: ProductDto[]): ProductRow[] =>
  products.length
    ? products.map((p) => ({
        name: p.name,
        purchasePrice: fromNumber(p.purchasePrice),
        sellingPrice: fromNumber(p.sellingPrice),
      }))
    : [emptyProduct];

/** Rows with anything filled in, as saved on the lead. */
const fromProductRows = (rows: ProductRow[]): ProductDto[] =>
  rows
    .filter((r) => r.name.trim() || r.purchasePrice.trim() || r.sellingPrice.trim())
    .map((r) => ({
      name: r.name.trim(),
      purchasePrice: toNumber(r.purchasePrice),
      sellingPrice: toNumber(r.sellingPrice),
    }));

/** "Profit ৳700 per sale · 58% margin", once both prices are known. */
function profitHint(row: ProductRow) {
  const buy = toNumber(row.purchasePrice);
  const sell = toNumber(row.sellingPrice);
  if (buy == null || sell == null || Number.isNaN(buy) || Number.isNaN(sell) || sell <= 0) {
    return null;
  }
  const profit = sell - buy;
  return {
    loss: profit < 0,
    text: `${profit < 0 ? 'Loss' : 'Profit'} ${formatMoney(Math.abs(profit))} per sale · ${Math.round((profit / sell) * 100)}% margin`,
  };
}

function ProductsField({
  rows,
  onChange,
  editable,
}: {
  rows: ProductRow[];
  onChange: (rows: ProductRow[]) => void;
  editable: boolean;
}) {
  const setRow = (i: number, patch: Partial<ProductRow>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-neutral-800">Best-selling products</legend>
      <ul className="space-y-3">
        {rows.map((row, i) => {
          const hint = profitHint(row);
          return (
            <li key={i} className="rounded-xl border border-black/[0.07] bg-neutral-50/60 p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">Product {i + 1}</p>
                {editable && rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onChange(rows.filter((_, j) => j !== i))}
                    aria-label={`Remove product ${i + 1}`}
                    className="grid size-7 place-items-center rounded-lg text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Product name">
                  {(p) => (
                    <Input
                      {...p}
                      placeholder="e.g. Kurti"
                      value={row.name}
                      onChange={(e) => setRow(i, { name: e.target.value })}
                    />
                  )}
                </Field>
                <MoneyField
                  label="Purchasing price"
                  value={row.purchasePrice}
                  onChange={(x) => setRow(i, { purchasePrice: x })}
                  hint=""
                />
                <MoneyField
                  label="Selling price"
                  value={row.sellingPrice}
                  onChange={(x) => setRow(i, { sellingPrice: x })}
                  hint=""
                />
              </div>
              {hint && (
                <p
                  className={cn(
                    'mt-2.5 text-xs font-medium',
                    hint.loss ? 'text-red-600' : 'text-emerald-700',
                  )}
                >
                  {hint.text}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {editable && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => onChange([...rows, emptyProduct])}
        >
          <Plus className="size-4" aria-hidden />
          Add product
        </Button>
      )}
    </fieldset>
  );
}

/** One numbered step of the discovery call, in the order you go through them. */
function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3 py-5 first:pt-0 sm:gap-4">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-neutral-950 text-xs font-semibold text-white tabular-nums">
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-3">{children}</div>
    </li>
  );
}

const stepLabel = 'text-sm font-medium text-neutral-800';

/** Pick one (or none: clicking the chosen option clears it). */
function ChoicePills<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? null : o.value)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm transition-colors disabled:cursor-default',
              on
                ? 'border-neutral-950 bg-neutral-950 text-white'
                : 'border-black/10 bg-white text-neutral-600 hover:border-black/30',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const formatRoas = (roas: number) => `${Number(roas.toFixed(2))}X`;

/** Updates as you type ad spend and delivered sales, so you can say the number on the call. */
function RoasResult({ adSpend, delivered }: { adSpend: number | null; delivered: number | null }) {
  const roas = calculateRoas(adSpend, delivered);
  return (
    <div
      aria-live="polite"
      className={cn(
        'rounded-xl p-4',
        roas == null
          ? 'bg-neutral-100 text-neutral-500'
          : 'border border-hud/40 bg-hud/10 text-neutral-950 shadow-[0_0_28px_-8px_rgb(92_225_255/0.6)]',
      )}
    >
      {roas == null ? (
        <p className="text-sm">
          Fill in ad spend and delivered sales, and ROAS is calculated here.
        </p>
      ) : (
        <>
          <p className="font-serif text-5xl leading-none text-hud tabular-nums [text-shadow:0_0_24px_rgb(92_225_255/0.6)]">
            {formatRoas(roas)}
          </p>
          <p className="mt-2 text-xs text-neutral-500 tabular-nums">
            {formatMoney(delivered!)} delivered ÷ {formatMoney(adSpend!)} ad spend
          </p>
        </>
      )}
    </div>
  );
}

function DiscoveryCard({ lead }: { lead: LeadDto }) {
  const canWrite = useCan('leads:write');
  const update = useUpdateLead(lead.id);
  const d = lead.discovery;
  const form = useSyncedForm({
    monthlyRevenue: fromNumber(d.monthlyRevenue),
    targetRevenue: fromNumber(d.targetRevenue),
    targetMonths: d.targetMonths,
    adsRunBy: d.adsRunBy,
    partnerStatus: d.partnerStatus,
    monthlyAdSpend: fromNumber(d.monthlyAdSpend),
    deliveredSales: fromNumber(d.deliveredSales),
    products: toProductRows(d.products),
    productNotes: d.productNotes,
    returnsPerTen: fromNumber(d.returnsPerTen),
    whyAgency: d.whyAgency,
    businessType: d.businessType,
    averageOrderValue: fromNumber(d.averageOrderValue),
    channels: d.channels,
    notes: d.notes,
  });
  const v = form.values;
  const revenue = toNumber(v.monthlyRevenue);
  const target = toNumber(v.targetRevenue);
  const adSpend = toNumber(v.monthlyAdSpend);
  const delivered = toNumber(v.deliveredSales);
  const returns = toNumber(v.returnsPerTen);

  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      {
        discovery: {
          monthlyRevenue: revenue,
          targetRevenue: target,
          targetMonths: v.targetMonths,
          adsRunBy: v.adsRunBy,
          partnerStatus: v.partnerStatus,
          monthlyAdSpend: adSpend,
          deliveredSales: delivered,
          products: fromProductRows(v.products),
          productNotes: v.productNotes,
          returnsPerTen: returns,
          whyAgency: v.whyAgency,
          businessType: v.businessType,
          averageOrderValue: toNumber(v.averageOrderValue),
          channels: v.channels,
          notes: v.notes,
        },
      },
      { onSuccess: () => toast.success('Discovery form saved') },
    );
  };

  const toggleChannel = (c: SalesChannel) =>
    form.set(
      'channels',
      v.channels.includes(c) ? v.channels.filter((x) => x !== c) : [...v.channels, c],
    );

  return (
    <Card>
      <CardHeader title="Discovery" description="What you learn on the first call, in order." />
      <form onSubmit={save} className="space-y-5 p-5">
        <fieldset disabled={!canWrite} className="space-y-5">
          <ol className="divide-y divide-black/[0.06]">
            <Step n={1}>
              <MoneyField
                label="Current monthly revenue"
                value={v.monthlyRevenue}
                onChange={(x) => form.set('monthlyRevenue', x)}
              />
            </Step>

            <Step n={2}>
              <MoneyField
                label="Revenue goal"
                value={v.targetRevenue}
                onChange={(x) => form.set('targetRevenue', x)}
                hint={
                  revenue && target && revenue > 0
                    ? `= ${formatTakaShort(target)} taka · ${Number((target / revenue).toFixed(1))}× today`
                    : undefined
                }
              />
              <div>
                <p className={cn(stepLabel, 'mb-2')}>Timeframe</p>
                <ChoicePills
                  label="Timeframe"
                  options={[
                    { value: 3, label: '3 months' },
                    { value: 6, label: '6 months' },
                  ]}
                  value={v.targetMonths}
                  onChange={(x) => form.set('targetMonths', x as 3 | 6 | null)}
                />
              </div>
            </Step>

            <Step n={3}>
              <Field label="Who runs their ads">
                {(p) => (
                  <Input
                    {...p}
                    placeholder="e.g. The owner, a freelancer, an agency"
                    value={v.adsRunBy}
                    onChange={(e) => form.set('adsRunBy', e.target.value)}
                  />
                )}
              </Field>
            </Step>

            <Step n={4}>
              <div>
                <p className={cn(stepLabel, 'mb-2')}>Alone or with a partner</p>
                <ChoicePills
                  label="Alone or with a partner"
                  options={partnerStatuses.map((s) => ({
                    value: s,
                    label: partnerStatusLabels[s],
                  }))}
                  value={v.partnerStatus}
                  onChange={(x) => form.set('partnerStatus', x)}
                />
              </div>
            </Step>

            <Step n={5}>
              <MoneyField
                label="Ad spend, last 30 days"
                value={v.monthlyAdSpend}
                onChange={(x) => form.set('monthlyAdSpend', x)}
                hint={
                  adSpend && revenue && revenue > 0
                    ? `= ${formatTakaShort(adSpend)} taka · ${Math.round((adSpend / revenue) * 100)}% of revenue`
                    : undefined
                }
              />
            </Step>

            <Step n={6}>
              <MoneyField
                label="Delivered sales, last 30 days"
                value={v.deliveredSales}
                onChange={(x) => form.set('deliveredSales', x)}
              />
            </Step>

            <Step n={7}>
              <ProductsField
                rows={v.products}
                onChange={(rows) => form.set('products', rows)}
                editable={canWrite}
              />
              <Field label="Product discussion">
                {(p) => (
                  <Textarea
                    {...p}
                    rows={2}
                    value={v.productNotes}
                    onChange={(e) => form.set('productNotes', e.target.value)}
                  />
                )}
              </Field>
            </Step>

            <Step n={8}>
              <div>
                <p className={cn(stepLabel, 'mb-2')}>ROAS</p>
                <RoasResult adSpend={adSpend} delivered={delivered} />
              </div>
            </Step>

            <Step n={9}>
              <Field
                label="Return parcels out of 10"
                hint={
                  returns != null && returns >= 0 && returns <= 10
                    ? `= ${returns * 10}% returned`
                    : undefined
                }
              >
                {(p) => (
                  <div className="relative">
                    <Input
                      {...p}
                      type="number"
                      min={0}
                      max={10}
                      step={1}
                      inputMode="numeric"
                      className="pr-16"
                      value={v.returnsPerTen}
                      onChange={(e) => form.set('returnsPerTen', e.target.value)}
                    />
                    <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm text-neutral-400">
                      out of 10
                    </span>
                  </div>
                )}
              </Field>
            </Step>

            <Step n={10}>
              <Field label="Why they want an agency">
                {(p) => (
                  <Textarea
                    {...p}
                    rows={3}
                    value={v.whyAgency}
                    onChange={(e) => form.set('whyAgency', e.target.value)}
                  />
                )}
              </Field>
            </Step>
          </ol>

          <div className="space-y-4 border-t border-black/[0.06] pt-5">
            <p className="text-sm font-semibold">More details</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="What's the business?">
                {(p) => (
                  <Input
                    {...p}
                    placeholder="e.g. Women's fashion brand"
                    value={v.businessType}
                    onChange={(e) => form.set('businessType', e.target.value)}
                  />
                )}
              </Field>
              <MoneyField
                label="Average order value"
                value={v.averageOrderValue}
                onChange={(x) => form.set('averageOrderValue', x)}
              />
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-medium text-neutral-800">Where they sell</legend>
              <div className="flex flex-wrap gap-1.5">
                {salesChannels.map((c) => {
                  const on = v.channels.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleChannel(c)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-sm transition-colors disabled:cursor-default',
                        on
                          ? 'border-neutral-950 bg-neutral-950 text-white'
                          : 'border-black/10 bg-white text-neutral-600 hover:border-black/30',
                      )}
                    >
                      {salesChannelLabels[c]}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <Field label="Notes from the call">
              {(p) => (
                <Textarea
                  {...p}
                  rows={4}
                  placeholder="Goals, problems, what's worked before, competitors…"
                  value={v.notes}
                  onChange={(e) => form.set('notes', e.target.value)}
                />
              )}
            </Field>
          </div>
        </fieldset>
        {canWrite && (
          <SaveBar
            dirty={form.dirty}
            onReset={form.reset}
            loading={update.isPending}
            label="Save discovery"
          />
        )}
      </form>
    </Card>
  );
}

function OfferCard({ lead }: { lead: LeadDto }) {
  const canWrite = useCan('leads:write');
  const update = useUpdateLead(lead.id);
  const form = useSyncedForm({
    salesTarget: fromNumber(lead.offer.salesTarget),
    commissionPercent: fromNumber(lead.offer.commissionPercent),
    notes: lead.offer.notes,
  });
  const v = form.values;
  const target = toNumber(v.salesTarget);
  const percent = toNumber(v.commissionPercent);

  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      { offer: { salesTarget: target, commissionPercent: percent, notes: v.notes } },
      { onSuccess: () => toast.success('Offer saved') },
    );
  };

  return (
    <Card>
      <CardHeader
        title="Offer"
        description="Decided with the team after the test campaign, before the offer meeting."
      />
      <form onSubmit={save} className="space-y-4 p-5">
        <fieldset disabled={!canWrite} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <MoneyField
              label="Monthly sales target"
              value={v.salesTarget}
              onChange={(x) => form.set('salesTarget', x)}
              hint={
                target
                  ? `= ${formatTakaShort(target)} taka. No fees until they reach it.`
                  : 'No fees until they reach it.'
              }
            />
            <Field label="Your share of sales">
              {(p) => (
                <SuffixInput
                  {...p}
                  suffix="%"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  inputMode="decimal"
                  value={v.commissionPercent}
                  onChange={(e) => form.set('commissionPercent', e.target.value)}
                />
              )}
            </Field>
          </div>
          {target != null && percent != null && target > 0 && (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              At the target, Muvance earns{' '}
              <span className="font-semibold">{formatMoney((target * percent) / 100)}</span> a
              month.
            </p>
          )}
          <Field label="Team notes" hint="Internal only. The client never sees this.">
            {(p) => (
              <Textarea
                {...p}
                rows={3}
                value={v.notes}
                onChange={(e) => form.set('notes', e.target.value)}
              />
            )}
          </Field>
        </fieldset>
        {canWrite && (
          <SaveBar
            dirty={form.dirty}
            onReset={form.reset}
            loading={update.isPending}
            label="Save offer"
          />
        )}
      </form>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Activity                                                            */
/* ------------------------------------------------------------------ */

function ActivityComposer({ leadId, onLogCall }: { leadId: string; onLogCall: () => void }) {
  const add = useAddActivity(leadId);
  const [body, setBody] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    add.mutate(
      { type: 'note', body },
      {
        onSuccess: () => {
          setBody('');
          toast.success('Note added');
        },
      },
    );
  };

  return (
    <Card>
      <form onSubmit={submit} className="p-4">
        <Textarea
          aria-label="Note"
          rows={3}
          placeholder="Write a note…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e);
          }}
        />
        <div className="mt-3 flex items-center gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={onLogCall}>
            <PhoneCall className="size-3.5" aria-hidden />
            Log a call
          </Button>
          <span className="hidden text-xs text-neutral-400 sm:inline">Ctrl + Enter to save</span>
          <Button
            type="submit"
            size="sm"
            loading={add.isPending}
            disabled={!body.trim()}
            className="ml-auto"
          >
            <StickyNote className="size-3.5" aria-hidden />
            Add note
          </Button>
        </div>
      </form>
    </Card>
  );
}

const activityIcons: Record<ActivityType, LucideIcon> = {
  created: Sparkles,
  note: StickyNote,
  call: PhoneCall,
  stage_changed: ArrowRightLeft,
  assigned: UserCheck,
  updated: PencilLine,
  meeting_booked: CalendarPlus,
  meeting_updated: CalendarCheck,
  follow_up: AlarmClock,
};

function Timeline({ activities }: { activities: ActivityDto[] }) {
  return (
    <Card>
      <CardHeader
        title="Activity"
        description={`${activities.length} ${activities.length === 1 ? 'event' : 'events'}`}
      />
      {activities.length === 0 ? (
        <EmptyState title="No activity yet" />
      ) : (
        <ol className="px-5 py-4">
          {activities.map((activity, i) => {
            const Icon = activityIcons[activity.type];
            const isText = activity.type === 'note' || activity.type === 'call';
            return (
              <li key={activity.id} className="relative flex gap-4 pb-6 last:pb-0">
                {i < activities.length - 1 && (
                  <span
                    className="absolute top-9 bottom-0 left-[17px] w-px bg-black/[0.07]"
                    aria-hidden
                  />
                )}
                <span
                  className={cn(
                    'relative grid size-9 shrink-0 place-items-center rounded-full',
                    isText ? 'bg-neutral-950 text-white' : 'bg-neutral-100 text-neutral-500',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1 pt-1.5">
                  <p className="text-sm">
                    <span className="font-medium">{activity.actor?.name ?? 'Website'}</span>{' '}
                    <span className="text-neutral-400" title={formatDateTime(activity.createdAt)}>
                      · {formatRelative(activity.createdAt)}
                    </span>
                  </p>
                  {isText ? (
                    <div className="mt-2 rounded-xl bg-neutral-50 px-3.5 py-2.5 text-sm whitespace-pre-wrap text-neutral-800">
                      {activity.type === 'call' && (
                        <p className="mb-1 text-xs font-medium text-neutral-500">Call</p>
                      )}
                      {activity.body}
                    </div>
                  ) : (
                    <p className="mt-0.5 text-sm text-neutral-600">{activity.body}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Side column                                                         */
/* ------------------------------------------------------------------ */

function FollowUpsCard({
  lead,
  followUps,
  onAdd,
  onMove,
  onCall,
}: {
  lead: LeadDto;
  followUps: FollowUpDto[];
  onAdd: () => void;
  onMove: (f: FollowUpDto) => void;
  onCall: (f: FollowUpDto) => void;
}) {
  const canWrite = useCan('leads:write');
  const update = useUpdateFollowUp();
  const open = followUps.filter((f) => f.status === 'open');
  const done = followUps.filter((f) => f.status === 'done');
  const needsStep = openStages.includes(lead.stage) && !open.length && !lead.nextMeetingAt;

  return (
    <Card>
      <CardHeader
        title="Follow-ups"
        description={open.length ? undefined : 'Nothing planned'}
        action={
          canWrite && (
            <Button size="sm" variant="secondary" onClick={onAdd}>
              <AlarmClock className="size-3.5" aria-hidden />
              Set
            </Button>
          )
        }
      />
      {needsStep && (
        <p className="mx-5 mb-4 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          No next step: no meeting and no follow-up. Set a follow-up so they don&apos;t slip.
        </p>
      )}
      {open.length > 0 && (
        <ul className="divide-y divide-black/[0.05]">
          {open.map((f) => (
            <li key={f.id} className="px-5 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <DueLabel dueAt={f.dueAt} className="text-sm" />
                <span className="text-xs text-neutral-500">
                  {followUpChannelLabels[f.channel]}
                  {f.assignee ? ` · ${f.assignee.name}` : ''}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-neutral-500">{formatDateTime(f.dueAt)}</p>
              {f.note && <p className="mt-1 text-sm text-neutral-700">{f.note}</p>}
              {canWrite && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {f.channel === 'call' ? (
                    <Button size="sm" onClick={() => onCall(f)}>
                      <PhoneCall className="size-3.5" aria-hidden />
                      Log call
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() =>
                        update.mutate(
                          { id: f.id, status: 'done' },
                          { onSuccess: () => toast.success('Follow-up done') },
                        )
                      }
                    >
                      Done
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => onMove(f)}>
                    Move
                  </Button>
                  <Button
                    size="sm"
                    variant="danger-ghost"
                    onClick={() => update.mutate({ id: f.id, status: 'cancelled' })}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <p className="border-t border-black/[0.05] px-5 py-3 text-xs text-neutral-500">
          Last done {formatRelative(done[0]!.doneAt ?? done[0]!.dueAt)}
          {done[0]!.note ? `: ${done[0]!.note}` : ''}
        </p>
      )}
    </Card>
  );
}

function MeetingsCard({
  meetings,
  onSchedule,
  onMissed,
}: {
  meetings: MeetingDto[];
  onSchedule: () => void;
  onMissed: (meeting: MeetingDto) => void;
}) {
  const canWrite = useCan('leads:write');
  const update = useUpdateMeeting();

  return (
    <Card>
      <CardHeader
        title="Meetings"
        description={meetings.length ? undefined : 'None yet'}
        action={
          canWrite && (
            <Button size="sm" variant="secondary" onClick={onSchedule}>
              <CalendarPlus className="size-3.5" aria-hidden />
              Schedule
            </Button>
          )
        }
      />
      {meetings.length > 0 && (
        <ul className="divide-y divide-black/[0.05]">
          {meetings.map((m) => (
            <li key={m.id} className="px-5 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {formatDay(m.startsAt)}
                    <MeetingTypeBadge type={m.type} />
                    {m.fromRequalify && <RequalifiedBadge />}
                  </p>
                  <p className="text-sm text-neutral-500">
                    {formatTime(m.startsAt)} – {formatTime(m.endsAt)}
                  </p>
                  {m.notes && (
                    <p className="mt-1 text-sm whitespace-pre-line text-neutral-700">{m.notes}</p>
                  )}
                </div>
                <MeetingStatusBadge status={m.status} />
              </div>
              {canWrite && m.status === 'scheduled' && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => update.mutate({ id: m.id, status: 'completed' })}
                  >
                    Completed
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => onMissed(m)}>
                    Didn&apos;t happen
                  </Button>
                  <Button
                    size="sm"
                    variant="danger-ghost"
                    onClick={() =>
                      confirm(
                        `Cancel this ${meetingTypeLabels[m.type].toLowerCase()}? The time opens up again.`,
                      ) && update.mutate({ id: m.id, status: 'cancelled' })
                    }
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ContactCard({ lead }: { lead: LeadDto }) {
  const canWrite = useCan('leads:write');
  const update = useUpdateLead(lead.id);
  const form = useSyncedForm({
    name: lead.name,
    phone: lead.phone,
    businessName: lead.businessName,
    website: lead.website,
    tags: lead.tags.join(', '),
  });
  const v = form.values;
  const [checkWebsite, setCheckWebsite] = useState(false);
  const websiteError =
    checkWebsite && v.website.trim() && !isWebsite(v.website) ? WEBSITE_ERROR : undefined;

  const save = (e: FormEvent) => {
    e.preventDefault();
    setCheckWebsite(true);
    if (v.website.trim() && !isWebsite(v.website)) return;
    update.mutate(
      {
        name: v.name,
        phone: v.phone,
        businessName: v.businessName,
        website: v.website,
        tags: v.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      },
      { onSuccess: () => toast.success('Contact details saved') },
    );
  };

  return (
    <Card>
      <CardHeader title="Contact" />
      <form onSubmit={save} className="space-y-4 p-5">
        <fieldset disabled={!canWrite} className="space-y-4">
          <Field label="Name">
            {(p) => (
              <Input {...p} value={v.name} onChange={(e) => form.set('name', e.target.value)} />
            )}
          </Field>
          <Field label="Phone">
            {(p) => (
              <Input
                {...p}
                type="tel"
                value={v.phone}
                onChange={(e) => form.set('phone', e.target.value)}
              />
            )}
          </Field>
          <Field label="Business name">
            {(p) => (
              <Input
                {...p}
                value={v.businessName}
                onChange={(e) => form.set('businessName', e.target.value)}
              />
            )}
          </Field>
          <Field label="Website" error={websiteError}>
            {(p) => (
              <Input
                {...p}
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="yourbrand.com"
                value={v.website}
                onChange={(e) => form.set('website', e.target.value)}
              />
            )}
          </Field>
          <Field label="Tags" hint="Separate with commas, e.g. fashion, referral">
            {(p) => (
              <Input {...p} value={v.tags} onChange={(e) => form.set('tags', e.target.value)} />
            )}
          </Field>
        </fieldset>
        {(lead.monthlySales || lead.message) && (
          <div className="space-y-1 rounded-xl bg-neutral-50 px-3.5 py-3 text-sm">
            <p className="text-xs font-medium text-neutral-500">When they booked</p>
            {lead.monthlySales && <p>Monthly sales: {lead.monthlySales}</p>}
            {lead.message && <p className="text-neutral-600">“{lead.message}”</p>}
          </div>
        )}
        {canWrite && <SaveBar dirty={form.dirty} onReset={form.reset} loading={update.isPending} />}
      </form>
    </Card>
  );
}
