import {
  leadStageLabels,
  leadStages,
  lostReasonLabels,
  lostReasons,
  type GuidelinePaymentStatus,
  type LeadStage,
  type LeadTrack,
  type MeetingStatus,
  type MeetingType,
} from '@muvance/shared';

// Spelled out (not built from strings) so Tailwind sees every class.
export const stageStyles: Record<LeadStage, { badge: string; dot: string; bar: string }> = {
  discovery_booked: { badge: 'bg-sky-50 text-sky-700', dot: 'bg-sky-500', bar: 'bg-sky-400' },
  growth_starter: {
    badge: 'bg-yellow-50 text-yellow-800',
    dot: 'bg-yellow-500',
    bar: 'bg-yellow-400',
  },
  website_lead: { badge: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500', bar: 'bg-blue-400' },
  disqualified: { badge: 'bg-rose-50 text-rose-700', dot: 'bg-rose-500', bar: 'bg-rose-400' },
  discovery_done: {
    badge: 'bg-violet-50 text-violet-700',
    dot: 'bg-violet-500',
    bar: 'bg-violet-400',
  },
  ad_access: { badge: 'bg-indigo-50 text-indigo-700', dot: 'bg-indigo-500', bar: 'bg-indigo-400' },
  test_running: { badge: 'bg-cyan-50 text-cyan-700', dot: 'bg-cyan-500', bar: 'bg-cyan-400' },
  team_review: { badge: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500', bar: 'bg-amber-400' },
  proposal_booked: {
    badge: 'bg-orange-50 text-orange-700',
    dot: 'bg-orange-500',
    bar: 'bg-orange-400',
  },
  won: { badge: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500', bar: 'bg-emerald-500' },
  guideline_offered: {
    badge: 'bg-yellow-50 text-yellow-800',
    dot: 'bg-yellow-500',
    bar: 'bg-yellow-400',
  },
  intake_booked: { badge: 'bg-teal-50 text-teal-700', dot: 'bg-teal-500', bar: 'bg-teal-400' },
  guideline_prep: {
    badge: 'bg-fuchsia-50 text-fuchsia-700',
    dot: 'bg-fuchsia-500',
    bar: 'bg-fuchsia-400',
  },
  presentation_booked: {
    badge: 'bg-pink-50 text-pink-700',
    dot: 'bg-pink-500',
    bar: 'bg-pink-400',
  },
  guideline_delivered: {
    badge: 'bg-lime-50 text-lime-800',
    dot: 'bg-lime-500',
    bar: 'bg-lime-500',
  },
  lost: { badge: 'bg-neutral-100 text-neutral-600', dot: 'bg-neutral-400', bar: 'bg-neutral-300' },
};

export const stageOptions = leadStages.map((stage) => ({
  value: stage,
  label: leadStageLabels[stage],
}));

export const lostReasonOptions = lostReasons.map((reason) => ({
  value: reason,
  label: lostReasonLabels[reason],
}));

export const meetingStyles: Record<MeetingStatus, string> = {
  scheduled: 'bg-sky-50 text-sky-700',
  completed: 'bg-emerald-50 text-emerald-700',
  no_show: 'bg-amber-50 text-amber-700',
  cancelled: 'bg-neutral-100 text-neutral-500',
};

export const meetingTypeStyles: Record<MeetingType, string> = {
  discovery: 'bg-neutral-100 text-neutral-700',
  proposal: 'bg-neutral-950 text-white',
  intake: 'bg-teal-50 text-teal-700',
  presentation: 'bg-pink-50 text-pink-700',
  growth: 'bg-yellow-100 text-yellow-900',
  webfolio: 'bg-blue-50 text-blue-700',
};

export const trackStyles: Record<LeadTrack, string> = {
  established: 'bg-sky-50 text-sky-800',
  early_stage: 'bg-yellow-50 text-yellow-800',
};

/** Short names for badges. */
export const trackShortLabels: Record<LeadTrack, string> = {
  established: 'Established',
  early_stage: 'Early-stage',
};

export const paymentStyles: Record<GuidelinePaymentStatus, string> = {
  unpaid: 'bg-neutral-100 text-neutral-600',
  claimed: 'bg-amber-50 text-amber-800',
  paid: 'bg-emerald-50 text-emerald-700',
  pay_later: 'bg-violet-50 text-violet-700',
};

/** The steps each track goes through, for the progress bar and the pipeline board. */
export const establishedSteps: { stage: LeadStage; label: string }[] = [
  { stage: 'discovery_booked', label: 'Discovery call' },
  { stage: 'discovery_done', label: 'Discovery done' },
  { stage: 'ad_access', label: 'Ad access' },
  { stage: 'test_running', label: 'Test campaign' },
  { stage: 'team_review', label: 'Team review' },
  { stage: 'proposal_booked', label: 'Offer' },
  { stage: 'won', label: 'Onboarded' },
];

export const earlyStageSteps: { stage: LeadStage; label: string }[] = [
  { stage: 'disqualified', label: 'Requalify' },
  { stage: 'guideline_offered', label: 'Payment' },
  { stage: 'intake_booked', label: 'Intake' },
  { stage: 'guideline_prep', label: 'Preparing' },
  { stage: 'presentation_booked', label: 'Presentation' },
  { stage: 'guideline_delivered', label: 'Delivered' },
];
