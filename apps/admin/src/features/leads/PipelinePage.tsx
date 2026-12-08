import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { CalendarClock, KeyRound } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  leadStageLabels,
  leadTrackLabels,
  meetingTypeShortLabels,
  type LeadDto,
  type LeadStage,
  type LeadTrack,
} from '@muvance/shared';
import { PageHeader, Spinner } from '@/components/ui/misc';
import { useCan } from '@/features/auth/auth';
import { cn } from '@/lib/cn';
import { formatDay, formatTakaShort, formatTime } from '@/lib/format';
import { useLeads, useMoveLead } from './leads-api';
import { LostReasonModal } from './LostReasonModal';
import { DisqualifyModal } from './OnboardingModals';
import { PaymentBadge, RequalifiedBadge } from './stage-badges';
import { useFromHere } from './back-link';
import { NextStepHint } from './FollowUpTools';
import { stageStyles } from './stages';

/** Each track has its own board. Lost sits at the end of both. */
const boards: Record<LeadTrack, { stages: LeadStage[]; hint: string }> = {
  established: {
    stages: [
      'discovery_booked',
      'discovery_done',
      'ad_access',
      'test_running',
      'team_review',
      'proposal_booked',
      'won',
      'lost',
    ],
    hint: 'Discovery call, ad account access, a few days of test campaigns, then the offer.',
  },
  early_stage: {
    stages: [
      'disqualified',
      'guideline_offered',
      'intake_booked',
      'guideline_prep',
      'presentation_booked',
      'guideline_delivered',
      'lost',
    ],
    hint: 'Requalify, Growth Guideline payment, intake meeting, preparing, then the presentation.',
  },
};

export function PipelinePage() {
  const canWrite = useCan('leads:write');
  const move = useMoveLead();
  const [dragging, setDragging] = useState<LeadDto | null>(null);
  // A card dropped on Lost (or Disqualified) waits here until the dialog is answered.
  const [losing, setLosing] = useState<LeadDto | null>(null);
  const [disqualifying, setDisqualifying] = useState<LeadDto | null>(null);
  const [params, setParams] = useSearchParams();
  const track: LeadTrack = params.get('track') === 'early_stage' ? 'early_stage' : 'established';
  const board = boards[track];
  const sensors = useSensors(
    // A small distance threshold so clicks still open the lead.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const onDragStart = (e: DragStartEvent) => setDragging(e.active.data.current?.lead ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const lead = e.active.data.current?.lead as LeadDto | undefined;
    const stage = e.over?.id as LeadStage | undefined;
    if (!lead || !stage || stage === lead.stage) return;
    if (stage === 'lost') setLosing(lead);
    else if (stage === 'disqualified') setDisqualifying(lead);
    else move.mutate({ id: lead.id, stage });
  };

  return (
    <>
      <PageHeader
        title="Pipeline"
        description={canWrite ? `${board.hint} Drag leads between stages.` : board.hint}
      />
      <div
        role="group"
        aria-label="Track"
        className="mb-4 inline-flex gap-1 rounded-xl border border-hud/20 bg-void/60 p-1"
      >
        {(['established', 'early_stage'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={track === t}
            onClick={() => setParams(t === 'established' ? {} : { track: t }, { replace: true })}
            className={cn(
              'rounded-lg px-4 py-1.5 text-sm font-medium transition-colors',
              track === t ? 'bg-hud/15 text-hud' : 'text-neutral-500 hover:text-neutral-950',
            )}
          >
            {leadTrackLabels[t]}
          </button>
        ))}
      </div>
      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        {/* Scrolls sideways on small screens. */}
        <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
          <div
            className="grid gap-3"
            style={{
              gridTemplateColumns: `repeat(${board.stages.length}, minmax(10.5rem, 1fr))`,
            }}
          >
            {board.stages.map((stage) => (
              <Column key={stage} stage={stage} draggable={canWrite} />
            ))}
          </div>
        </div>
        <LostReasonModal
          open={!!losing}
          onClose={() => setLosing(null)}
          onConfirm={(lostReason) => {
            if (losing) move.mutate({ id: losing.id, stage: 'lost', lostReason });
            setLosing(null);
          }}
        />
        <DisqualifyModal
          lead={disqualifying}
          open={!!disqualifying}
          onClose={() => setDisqualifying(null)}
          onConfirm={(note) => {
            if (disqualifying) {
              move.mutate({
                id: disqualifying.id,
                stage: 'disqualified',
                ...(note && { disqualifyNote: note }),
              });
              toast.success(`${disqualifying.name} moved to requalify. Call them back.`);
            }
            setDisqualifying(null);
          }}
        />
        <DragOverlay dropAnimation={null}>
          {dragging && <LeadCard lead={dragging} overlay />}
        </DragOverlay>
      </DndContext>
    </>
  );
}

function Column({ stage, draggable }: { stage: LeadStage; draggable: boolean }) {
  const { data, isPending } = useLeads({ stage, sort: '-lastActivityAt', page: 1, pageSize: 200 });
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const leads = data?.items ?? [];

  return (
    <section
      ref={setNodeRef}
      aria-label={leadStageLabels[stage]}
      className={cn(
        'flex max-h-[calc(100dvh-14rem)] min-h-64 flex-col rounded-2xl border border-hud/15 bg-hud/[0.03] transition-all',
        isOver && 'border-hud/70 bg-hud/10 shadow-[0_0_28px_-6px_rgb(92_225_255/0.6)]',
      )}
    >
      <header className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <div className="flex items-center gap-2">
          <span className={cn('size-2 rounded-full', stageStyles[stage].dot)} />
          <h2 className="text-sm font-semibold">{leadStageLabels[stage]}</h2>
          <span className="rounded-full bg-white px-1.5 text-xs font-medium text-neutral-500">
            {data?.total ?? '–'}
          </span>
        </div>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
        {isPending ? (
          <div className="grid h-24 place-items-center">
            <Spinner className="size-4" />
          </div>
        ) : leads.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-neutral-400">No leads</p>
        ) : (
          leads.map((lead) => <DraggableCard key={lead.id} lead={lead} disabled={!draggable} />)
        )}
      </div>
    </section>
  );
}

function DraggableCard({ lead, disabled }: { lead: LeadDto; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: lead.id,
    data: { lead },
    disabled,
  });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn(isDragging && 'opacity-30')}>
      <LeadCard lead={lead} />
    </div>
  );
}

function LeadCard({ lead, overlay }: { lead: LeadDto; overlay?: boolean }) {
  const revenue = lead.discovery.monthlyRevenue;
  const percent = lead.offer.commissionPercent;
  const from = useFromHere('Pipeline');
  return (
    <Link
      to={`/leads/${lead.id}`}
      state={from}
      draggable={false}
      className={cn(
        'block rounded-xl border border-hud/20 bg-white p-3 text-sm transition-all hover:border-hud/70 hover:shadow-[0_0_18px_-4px_rgb(92_225_255/0.6)]',
        overlay && 'rotate-2 cursor-grabbing border-hud shadow-[0_0_30px_-4px_rgb(92_225_255/0.8)]',
      )}
    >
      <p className="flex items-center gap-1.5">
        <span className="truncate font-medium">{lead.name}</span>
        {lead.requalifiedAt && lead.track === 'established' && <RequalifiedBadge />}
      </p>
      <p className="truncate text-xs text-neutral-500">{lead.businessName || lead.phone}</p>
      {lead.nextMeetingAt && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-sky-700">
          <CalendarClock className="size-3.5" aria-hidden />
          {lead.nextMeetingType && lead.nextMeetingType !== 'discovery'
            ? `${meetingTypeShortLabels[lead.nextMeetingType]} `
            : ''}
          {formatDay(lead.nextMeetingAt)}, {formatTime(lead.nextMeetingAt)}
        </p>
      )}
      {lead.stage !== 'lost' && lead.stage !== 'won' && (
        <NextStepHint lead={lead} className="mt-2 flex" />
      )}
      {lead.stage === 'ad_access' && (
        <p
          className={cn(
            'mt-2 flex items-center gap-1.5 text-xs',
            lead.trial.adAccess ? 'text-emerald-700' : 'text-neutral-500',
          )}
        >
          <KeyRound className="size-3.5" aria-hidden />
          {lead.trial.adAccess ? 'Access: done' : 'Access: not yet'}
        </p>
      )}
      {lead.track === 'early_stage' && lead.stage !== 'lost' && (
        <div className="mt-2">
          <PaymentBadge status={lead.guideline.payment} />
        </div>
      )}
      {lead.track !== 'early_stage' && (revenue != null || percent != null) && (
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-neutral-700 tabular-nums">
            {revenue != null && `৳${formatTakaShort(revenue)}/mo`}
            {revenue != null && percent != null && ' · '}
            {percent != null && `${percent}%`}
          </span>
        </div>
      )}
    </Link>
  );
}
