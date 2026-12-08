import {
  guidelinePaymentStatusLabels,
  leadStageLabels,
  meetingStatusLabels,
  meetingTypeShortLabels,
  type GuidelinePaymentStatus,
  type LeadStage,
  type LeadTrack,
  type MeetingStatus,
  type MeetingType,
} from '@muvance/shared';
import { RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import {
  meetingStyles,
  meetingTypeStyles,
  paymentStyles,
  stageStyles,
  trackShortLabels,
  trackStyles,
} from './stages';

export function StageBadge({ stage, className }: { stage: LeadStage; className?: string }) {
  return (
    <Badge className={cn(stageStyles[stage].badge, className)}>
      <span className={cn('size-1.5 rounded-full', stageStyles[stage].dot)} />
      {leadStageLabels[stage]}
    </Badge>
  );
}

export function MeetingStatusBadge({ status }: { status: MeetingStatus }) {
  return <Badge className={meetingStyles[status]}>{meetingStatusLabels[status]}</Badge>;
}

export function MeetingTypeBadge({ type }: { type: MeetingType }) {
  return <Badge className={meetingTypeStyles[type]}>{meetingTypeShortLabels[type]}</Badge>;
}

export function TrackBadge({ track, className }: { track: LeadTrack; className?: string }) {
  return <Badge className={cn(trackStyles[track], className)}>{trackShortLabels[track]}</Badge>;
}

export function PaymentBadge({
  status,
  className,
}: {
  status: GuidelinePaymentStatus;
  className?: string;
}) {
  return (
    <Badge className={cn(paymentStyles[status], className)}>
      {guidelinePaymentStatusLabels[status]}
    </Badge>
  );
}

/** Booked from To requalify: they turned out to be an established business. */
export function RequalifiedBadge({ className }: { className?: string }) {
  return (
    <Badge className={cn('bg-violet-50 text-violet-700', className)}>
      <RotateCcw className="size-3" aria-hidden />
      Requalified
    </Badge>
  );
}
