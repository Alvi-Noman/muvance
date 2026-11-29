'use client';

import {
  AlertTriangle,
  Archive,
  FileDown,
  FlaskConical,
  MoreHorizontal,
  Pencil,
  Trophy,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { setAngleResultsAction, setAngleStatusAction, updateAngleAction } from '@/app/actions';
import { designerBriefText } from '@/lib/copy';
import type { Angle, AngleStatus } from '@/lib/data/angles';
import { cn, cpaOf, formatTk } from '@/lib/utils';
import {
  Badge,
  Button,
  CopyButton,
  Dialog,
  Input,
  Label,
  Menu,
  MenuItem,
  useToast,
  type Tone,
} from '../ui';
import { AngleForm } from './angle-form';

export const STATUS_META: Record<AngleStatus, { label: string; tone: Tone }> = {
  idea: { label: 'Idea', tone: 'slate' },
  in_graphic_test: { label: 'In graphic test', tone: 'blue' },
  daily_winner: { label: 'Daily winner', tone: 'green' },
  lost: { label: 'Lost', tone: 'red' },
  in_video_test: { label: 'In video test', tone: 'violet' },
  winning_hook: { label: 'Winning hook', tone: 'green' },
  video_lost: { label: 'Video lost', tone: 'red' },
  archived: { label: 'Archived', tone: 'slate' },
};

export const STAGE_TONE: Record<string, Tone> = { TOF: 'amber', MOF: 'blue', BOF: 'violet' };

export function LowSpendBadge({ spend, cap }: { spend: number | null; cap: number | null }) {
  if (!cap || spend == null || spend >= cap) return null;
  return (
    <Badge tone="amber" title={`Spend at least ${formatTk(cap)} (1× the CPA cap) before judging.`}>
      <AlertTriangle className="h-3 w-3" /> Not enough spend to judge
    </Badge>
  );
}

export function AngleCard({
  angle,
  productId,
  productName,
  cpaCap,
  onChange,
  compact,
  draggable,
}: {
  angle: Angle;
  productId: string;
  productName: string;
  cpaCap: number | null;
  onChange: (a: Angle) => void;
  compact?: boolean;
  draggable?: boolean;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [results, setResults] = useState(false);

  async function status(s: AngleStatus) {
    if (s === 'daily_winner' && cpaCap && (angle.spendTk ?? 0) < cpaCap) {
      if (
        !confirm(
          `This angle spent ${formatTk(angle.spendTk ?? 0)}, under the ${formatTk(cpaCap)} CPA cap. Each ad should spend at least 1× the CPA cap before judging. Mark it the winner anyway?`,
        )
      )
        return;
    }
    const r = await setAngleStatusAction(angle.id, s);
    if (!r.ok) return toast(r.error, 'error');
    onChange({
      ...angle,
      status: s,
      testDate:
        angle.testDate ??
        (s === 'in_graphic_test' || s === 'daily_winner'
          ? new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10)
          : null),
    });
    if (s === 'daily_winner')
      toast('Marked as the daily winner. Other angles tested that day are marked lost.');
  }

  const cpa = cpaOf(angle.spendTk, angle.purchases);
  const meta = STATUS_META[angle.status];

  return (
    <div
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData('text/angle', angle.id)}
      className={cn(
        'rounded-xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        draggable && 'cursor-grab active:cursor-grabbing',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={STAGE_TONE[angle.stage]}>{angle.stage}</Badge>
            {!compact ? <Badge tone={meta.tone}>{meta.label}</Badge> : null}
            {angle.source === 'manual' ? <Badge>Manual</Badge> : null}
          </div>
          <h3 className="mt-1.5 text-sm leading-snug font-semibold">{angle.name}</h3>
          {!compact ? <p className="mt-0.5 text-xs text-slate-500">{angle.oneLiner}</p> : null}
        </div>
        <Menu
          trigger={
            <Button variant="ghost" size="icon" aria-label="More">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
        >
          <MenuItem onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Edit
          </MenuItem>
          <MenuItem onClick={() => setResults(true)}>
            <FlaskConical className="h-4 w-4" /> Enter results
          </MenuItem>
          <MenuItem
            onClick={() =>
              window.open(`/api/pdf/designer?productId=${productId}&ids=${angle.id}`, '_blank')
            }
          >
            <FileDown className="h-4 w-4" /> Designer brief PDF
          </MenuItem>
          {angle.status !== 'archived' ? (
            <MenuItem onClick={() => status('archived')}>
              <Archive className="h-4 w-4" /> Archive
            </MenuItem>
          ) : (
            <MenuItem onClick={() => status('idea')}>Restore</MenuItem>
          )}
        </Menu>
      </div>

      <div className="bn mt-2.5 rounded-lg bg-slate-50 px-3 py-2">
        <div className="text-[15px] font-semibold">{angle.hookBn}</div>
        {!compact ? <div className="text-sm text-slate-600">{angle.subHeadlineBn}</div> : null}
      </div>

      {!compact ? (
        <dl className="mt-2.5 space-y-1 text-xs">
          <div>
            <dt className="inline font-medium text-slate-500">Visual: </dt>
            <dd className="inline text-slate-700">{angle.visualIdea}</dd>
          </div>
          {angle.proofElement ? (
            <div>
              <dt className="inline font-medium text-slate-500">Proof: </dt>
              <dd className="bn inline text-slate-700">{angle.proofElement}</dd>
            </div>
          ) : null}
          <div>
            <dt className="inline font-medium text-slate-500">CTA: </dt>
            <dd className="bn inline">
              <Badge tone="green" className="text-[11px]">
                {angle.ctaBadge}
              </Badge>
            </dd>
          </div>
          {angle.whyItCouldWin ? (
            <div>
              <dt className="inline font-medium text-slate-500">Why it could win: </dt>
              <dd className="inline text-slate-700">{angle.whyItCouldWin}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {angle.spendTk != null || angle.purchases != null ? (
        <button
          onClick={() => setResults(true)}
          className="mt-2.5 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-100 px-2.5 py-1.5 text-left text-xs text-slate-600 hover:bg-slate-50"
        >
          <span>Spend {formatTk(angle.spendTk)}</span>
          <span>{angle.purchases ?? 0} sales</span>
          <span>CPA {formatTk(cpa)}</span>
          {angle.ctr != null ? <span>CTR {angle.ctr}%</span> : null}
          <LowSpendBadge spend={angle.spendTk} cap={cpaCap} />
        </button>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-1.5">
        <CopyButton label="Designer brief" text={() => designerBriefText(angle, productName)} />
        {angle.status === 'idea' ? (
          <Button size="sm" variant="outline" onClick={() => status('in_graphic_test')}>
            <FlaskConical className="h-3.5 w-3.5" /> Start test
          </Button>
        ) : null}
        {angle.status === 'in_graphic_test' || angle.status === 'lost' ? (
          <Button size="sm" variant="outline" onClick={() => status('daily_winner')}>
            <Trophy className="h-3.5 w-3.5" /> Daily winner
          </Button>
        ) : null}
        {angle.status === 'in_graphic_test' || angle.status === 'daily_winner' ? (
          <Button size="sm" variant="ghost" onClick={() => status('lost')}>
            <XCircle className="h-3.5 w-3.5" /> Lost
          </Button>
        ) : null}
        {angle.status === 'in_graphic_test' && angle.spendTk == null ? (
          <Button size="sm" variant="ghost" onClick={() => setResults(true)}>
            Results
          </Button>
        ) : null}
      </div>

      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit angle" wide>
        <AngleForm
          initial={angle}
          submitLabel="Save"
          onSubmit={async (v) => {
            const r = await updateAngleAction(angle.id, v);
            if (!r.ok) return r.error;
            onChange({ ...angle, ...v });
            setEditing(false);
            return null;
          }}
        />
      </Dialog>
      <ResultsDialog
        open={results}
        onClose={() => setResults(false)}
        angle={angle}
        cpaCap={cpaCap}
        onSaved={onChange}
      />
    </div>
  );
}

function ResultsDialog({
  open,
  onClose,
  angle,
  cpaCap,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  angle: Angle;
  cpaCap: number | null;
  onSaved: (a: Angle) => void;
}) {
  const toast = useToast();
  const [spend, setSpend] = useState(angle.spendTk?.toString() ?? '');
  const [purchases, setPurchases] = useState(angle.purchases?.toString() ?? '');
  const [ctr, setCtr] = useState(angle.ctr?.toString() ?? '');
  const [day, setDay] = useState(angle.testDate ?? '');
  const n = (s: string) => (s.trim() === '' ? null : Number(s));
  const cpa = cpaOf(n(spend), n(purchases));
  return (
    <Dialog open={open} onClose={onClose} title={`Results · ${angle.name}`}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Spend (Tk)</Label>
          <Input
            type="number"
            inputMode="decimal"
            value={spend}
            onChange={(e) => setSpend(e.target.value)}
          />
        </div>
        <div>
          <Label>Purchases</Label>
          <Input
            type="number"
            inputMode="numeric"
            value={purchases}
            onChange={(e) => setPurchases(e.target.value)}
          />
        </div>
        <div>
          <Label>CTR %</Label>
          <Input
            type="number"
            inputMode="decimal"
            step="0.01"
            value={ctr}
            onChange={(e) => setCtr(e.target.value)}
          />
        </div>
        <div>
          <Label>Test day</Label>
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span>
          CPA: <b>{formatTk(cpa)}</b>
        </span>
        {cpaCap && cpa != null ? (
          <Badge tone={cpa <= cpaCap ? 'green' : 'red'}>
            {cpa <= cpaCap ? 'Under' : 'Over'} the {formatTk(cpaCap)} cap
          </Badge>
        ) : null}
        <LowSpendBadge spend={n(spend)} cap={cpaCap} />
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          onClick={async () => {
            const payload = {
              spendTk: n(spend),
              purchases: n(purchases) == null ? null : Math.round(n(purchases)!),
              ctr: n(ctr),
              testDate: day || null,
            };
            const r = await setAngleResultsAction(angle.id, payload);
            if (!r.ok) return toast(r.error, 'error');
            onSaved({ ...angle, ...payload });
            onClose();
          }}
        >
          Save results
        </Button>
      </div>
    </Dialog>
  );
}
