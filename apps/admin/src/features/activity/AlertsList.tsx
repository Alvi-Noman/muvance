import { BellRing } from 'lucide-react';
import { Link } from 'react-router';
import type { ActivityAlertDto, ActivityAlertType } from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, PageLoader } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { clock, dayLabel, useMarkAlertsSeen } from './activity-api';

export const ALERT_LABELS: Record<ActivityAlertType, string> = {
  'late-start': 'Late start',
  idle: 'Idle',
  offline: 'Offline',
  'long-break': 'Long breaks',
  'not-work-sites': 'Non-work sites',
  'low-activity': 'Low activity',
  'left-early': 'Left early',
};

const TONES: Record<ActivityAlertType, string> = {
  'late-start': 'bg-amber-500/15 text-amber-500',
  idle: 'bg-amber-500/15 text-amber-500',
  offline: 'bg-red-500/15 text-red-500',
  'long-break': 'bg-violet-500/15 text-violet-400',
  'not-work-sites': 'bg-red-500/15 text-red-500',
  'low-activity': 'bg-red-500/15 text-red-500',
  'left-early': 'bg-amber-500/15 text-amber-500',
};

export function AlertBadge({ type }: { type: ActivityAlertType }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        TONES[type],
      )}
    >
      {ALERT_LABELS[type]}
    </span>
  );
}

/** Every alert, newest first, grouped by day. */
export function AlertsList({ alerts }: { alerts: ActivityAlertDto[] | undefined }) {
  const markSeen = useMarkAlertsSeen();
  if (!alerts) return <PageLoader />;
  const unseen = alerts.filter((a) => !a.seen).length;
  const days = [...new Set(alerts.map((a) => a.day))];

  return (
    <Card>
      <CardHeader
        title="Alerts"
        description="Raised every few minutes during work hours. Managers also get them by email, and a full report after work."
        action={
          unseen > 0 && (
            <Button
              variant="secondary"
              size="sm"
              loading={markSeen.isPending}
              onClick={() => markSeen.mutate(null)}
            >
              Mark all as seen
            </Button>
          )
        }
      />
      {!alerts.length ? (
        <EmptyState
          icon={<BellRing className="size-5" />}
          title="No alerts"
          description="When someone is idle, offline, late or on non-work sites for too long, it shows up here."
        />
      ) : (
        days.map((day) => (
          <div key={day}>
            <p className="hud-label border-b border-black/[0.06] bg-black/[0.02] px-5 py-2 text-[10px] text-neutral-500">
              {dayLabel(day)}
            </p>
            <ul className="divide-y divide-black/[0.05]">
              {alerts
                .filter((a) => a.day === day)
                .map((a) => (
                  <li
                    key={a.id}
                    className={cn('flex items-start gap-3 px-5 py-3', !a.seen && 'bg-hud/[0.04]')}
                  >
                    <span className="w-16 shrink-0 pt-0.5 text-xs text-neutral-500 tabular-nums">
                      {clock(a.at)}
                    </span>
                    <AlertBadge type={a.type} />
                    <p className="min-w-0 flex-1 text-sm text-neutral-800">{a.message}</p>
                    <Link
                      to={`/activity/${a.userId}?day=${a.day}`}
                      className="shrink-0 text-xs font-medium text-hud hover:underline"
                    >
                      See their day
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        ))
      )}
    </Card>
  );
}
