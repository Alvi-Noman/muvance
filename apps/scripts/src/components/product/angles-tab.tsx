'use client';

import {
  ChevronDown,
  FileDown,
  LayoutGrid,
  List,
  Plus,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addAngleAction, setAngleStatusAction } from '@/app/actions';
import type { Angle, AngleStatus } from '@/lib/data/angles';
import { postStream } from '@/lib/stream-client';
import { useSyncedState } from '@/lib/use-synced-state';
import { cn } from '@/lib/utils';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Input,
  Menu,
  MenuItem,
  Select,
  Skeleton,
  UsageNote,
  useToast,
} from '../ui';
import { AngleCard, STATUS_META } from './angle-card';
import { AngleForm } from './angle-form';

type Considered = { name: string; oneLiner: string; hookBn: string };
type StreamAngle = {
  name: string;
  oneLiner: string;
  stage: 'TOF' | 'MOF' | 'BOF';
  hookBn: string;
  subHeadlineBn: string;
};
type Totals = { inputTokens: number; outputTokens: number; costUsd: number; calls: number };

const BOARD_COLUMNS: AngleStatus[] = [
  'idea',
  'in_graphic_test',
  'daily_winner',
  'lost',
  'in_video_test',
  'winning_hook',
  'video_lost',
];

export function AnglesTab({
  product,
  initialAngles,
  briefReady,
}: {
  product: { id: string; name: string; cpaCapTk: number | null; businessType: string };
  initialAngles: Angle[];
  briefReady: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const [angles, setAngles] = useSyncedState(initialAngles);
  const [count, setCount] = useState<2 | 4 | 6>(2);
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState<StreamAngle[]>([]);
  const [status, setStatus] = useState('');
  const [run, setRun] = useState<{
    ids: string[];
    considered: Considered[];
    totals: Totals;
  } | null>(null);
  const [showConsidered, setShowConsidered] = useState(false);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<'board' | 'list'>(sp.get('view') === 'list' ? 'list' : 'board');
  const [filterStatus, setFilterStatus] = useState('active');
  const [filterStage, setFilterStage] = useState('');
  const [filterDay, setFilterDay] = useState(sp.get('day') ?? '');
  const [q, setQ] = useState('');
  const started = useRef(false);

  async function generate() {
    if (busy) return;
    setBusy(true);
    setStreaming([]);
    setStatus('Thinking of new angles…');
    setRun(null);
    try {
      const out = await postStream<{
        angles: Angle[];
        considered: Considered[];
        totals: Totals;
        rejectedCount: number;
      }>('/api/generate/angles', { productId: product.id, count }, (e) => {
        if (e.type === 'partial') setStreaming(e.items as StreamAngle[]);
        if (e.type === 'status') setStatus(e.message);
      });
      setAngles((a) => [...out.angles, ...a]);
      setRun({ ids: out.angles.map((a) => a.id), considered: out.considered, totals: out.totals });
      if (out.angles.length < count)
        toast(
          `Only ${out.angles.length} new angles were unique enough. Try again for more.`,
          'warn',
        );
      router.replace(`/products/${product.id}?tab=angles`, { scroll: false });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Generation failed', 'error');
    } finally {
      setBusy(false);
      setStreaming([]);
      setStatus('');
    }
  }

  useEffect(() => {
    if (sp.get('generate') === '1' && !started.current && briefReady) {
      started.current = true;
      void generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (a: Angle) => setAngles((list) => list.map((x) => (x.id === a.id ? a : x)));
  const latest = run ? angles.filter((a) => run.ids.includes(a.id)) : [];

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return angles.filter((a) => {
      if (a.source === 'considered' && a.status === 'idea' && filterStatus === 'active')
        return true;
      if (filterStatus === 'active' && a.status === 'archived') return false;
      if (filterStatus !== 'active' && filterStatus !== 'all' && a.status !== filterStatus)
        return false;
      if (filterStage && a.stage !== filterStage) return false;
      if (
        filterDay &&
        a.testDate !== filterDay &&
        a.createdAt.toString().slice(0, 10) !== filterDay
      )
        return false;
      if (
        needle &&
        !`${a.name} ${a.oneLiner} ${a.hookBn} ${a.subHeadlineBn}`.toLowerCase().includes(needle)
      )
        return false;
      return true;
    });
  }, [angles, q, filterStatus, filterStage, filterDay]);

  async function drop(angleId: string, s: AngleStatus) {
    const a = angles.find((x) => x.id === angleId);
    if (!a || a.status === s) return;
    if (s === 'in_video_test' || s === 'winning_hook' || s === 'video_lost') {
      return toast('Video test statuses are set from the Video Tests tab.', 'warn');
    }
    const r = await setAngleStatusAction(angleId, s);
    if (!r.ok) return toast(r.error, 'error');
    if (s === 'daily_winner') router.refresh();
    else update({ ...a, status: s });
  }

  return (
    <div className="space-y-6">
      {product.businessType === 'lifestyle' ? (
        <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This is a <b>lifestyle</b> product. Lifestyle products (clothing etc.) should test{' '}
          <b>visuals</b>, not hooks. This hook flow is built for problem-solving products;
          visual-concept tools come in phase 2.
        </div>
      ) : null}
      {!briefReady ? (
        <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Finish the required brief fields first: angles are only as good as the brief.{' '}
          <a className="font-medium underline" href={`/products/${product.id}?tab=brief`}>
            Open the brief
          </a>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex">
          <Button
            onClick={generate}
            loading={busy}
            disabled={!briefReady}
            className="rounded-r-none"
          >
            {!busy ? <Sparkles className="h-4 w-4" /> : null}
            Generate {count} new angles
          </Button>
          <Menu
            trigger={
              <Button
                disabled={busy || !briefReady}
                className="rounded-l-none border-l border-brand-700 px-2"
                aria-label="How many"
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
            }
          >
            {([2, 4, 6] as const).map((n) => (
              <MenuItem key={n} onClick={() => setCount(n)}>
                {n} angles
              </MenuItem>
            ))}
          </Menu>
        </div>
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> Add angle manually
        </Button>
        <span className="text-xs text-slate-500">
          {angles.length} angles so far. New ones never repeat any of them.
        </span>
      </div>

      {busy || latest.length ? (
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {busy ? status || 'Generating…' : 'Today’s new angles'}
            </h2>
            {!busy && run ? (
              <div className="flex items-center gap-3">
                <UsageNote usage={run.totals} />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    window.open(
                      `/api/pdf/designer?productId=${product.id}&ids=${run.ids.join(',')}`,
                      '_blank',
                    )
                  }
                >
                  <FileDown className="h-3.5 w-3.5" /> Designer brief PDF
                </Button>
              </div>
            ) : null}
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {busy
              ? Array.from({ length: count }).map((_, i) => {
                  const s = streaming[i];
                  return s ? (
                    <div key={i} className="rounded-xl border border-brand-100 bg-white p-3.5">
                      <Badge tone="blue">{s.stage}</Badge>
                      <h3 className="mt-1.5 text-sm font-semibold">{s.name}</h3>
                      <p className="text-xs text-slate-500">{s.oneLiner}</p>
                      <div className="bn mt-2.5 rounded-lg bg-slate-50 px-3 py-2 text-[15px] font-semibold">
                        {s.hookBn}
                      </div>
                      <div className="bn mt-1 text-sm text-slate-600">{s.subHeadlineBn}</div>
                    </div>
                  ) : (
                    <div
                      key={i}
                      className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <Skeleton className="h-4 w-12" />
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-full" />
                      <Skeleton className="h-14 w-full" />
                      <Skeleton className="h-3 w-4/5" />
                    </div>
                  );
                })
              : latest.map((a) => (
                  <AngleCard
                    key={a.id}
                    angle={a}
                    productId={product.id}
                    productName={product.name}
                    cpaCap={product.cpaCapTk}
                    onChange={update}
                  />
                ))}
          </div>
          {!busy && run?.considered.length ? (
            <div className="mt-3 rounded-xl border border-slate-200 bg-white">
              <button
                className="flex w-full items-center justify-between px-4 py-2.5 text-sm font-medium"
                onClick={() => setShowConsidered((s) => !s)}
              >
                Other ideas from this run ({run.considered.length})
                <ChevronDown
                  className={cn('h-4 w-4 transition-transform', showConsidered && 'rotate-180')}
                />
              </button>
              {showConsidered ? (
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {run.considered.map((c, i) => (
                    <ConsideredRow
                      key={i}
                      c={c}
                      productId={product.id}
                      onSaved={(a) => setAngles((x) => [a, ...x])}
                    />
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              onClick={() => setView('board')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium',
                view === 'board' ? 'bg-slate-900 text-white' : 'text-slate-600',
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Board
            </button>
            <button
              onClick={() => setView('list')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium',
                view === 'list' ? 'bg-slate-900 text-white' : 'text-slate-600',
              )}
            >
              <List className="h-3.5 w-3.5" /> List
            </button>
          </div>
          {view === 'list' ? (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-slate-400" />
                <Input
                  className="w-48 pl-8"
                  placeholder="Search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <Select
                className="w-40"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="active">All but archived</option>
                <option value="all">Everything</option>
                {Object.entries(STATUS_META).map(([k, m]) => (
                  <option key={k} value={k}>
                    {m.label}
                  </option>
                ))}
              </Select>
              <Select
                className="w-28"
                value={filterStage}
                onChange={(e) => setFilterStage(e.target.value)}
              >
                <option value="">All stages</option>
                <option>TOF</option>
                <option>MOF</option>
                <option>BOF</option>
              </Select>
              <Input
                type="date"
                className="w-40"
                value={filterDay}
                onChange={(e) => setFilterDay(e.target.value)}
              />
              {filterDay ? (
                <Button size="sm" variant="ghost" onClick={() => setFilterDay('')}>
                  Clear day
                </Button>
              ) : null}
            </>
          ) : null}
        </div>

        {!angles.length ? (
          <EmptyState icon={<Sparkles className="h-8 w-8" />} title="No angles yet">
            Generate 2 new angles every day (Sat–Wed). The designer turns each into a static
            graphic, you run both, and you mark the one with the better CPA/CTR as the daily winner.
            Angles never repeat across this product’s whole history.
          </EmptyState>
        ) : view === 'board' ? (
          <div className="-mx-4 overflow-x-auto px-4 pb-2">
            <div className="flex min-w-max gap-3">
              {BOARD_COLUMNS.map((s) => {
                const col = angles.filter((a) => a.status === s);
                return (
                  <div
                    key={s}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData('text/angle');
                      if (id) void drop(id, s);
                    }}
                    className="w-72 shrink-0 rounded-xl bg-slate-100/70 p-2"
                  >
                    <div className="mb-2 flex items-center justify-between px-1.5 pt-0.5">
                      <span className="text-xs font-semibold text-slate-600">
                        {STATUS_META[s].label}
                      </span>
                      <span className="text-xs text-slate-400">{col.length}</span>
                    </div>
                    <div className="space-y-2">
                      {col.map((a) => (
                        <AngleCard
                          key={a.id}
                          angle={a}
                          productId={product.id}
                          productName={product.name}
                          cpaCap={product.cpaCapTk}
                          onChange={update}
                          compact
                          draggable
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((a) => (
              <AngleCard
                key={a.id}
                angle={a}
                productId={product.id}
                productName={product.name}
                cpaCap={product.cpaCapTk}
                onChange={update}
              />
            ))}
            {!filtered.length ? (
              <p className="text-sm text-slate-500">No angles match these filters.</p>
            ) : null}
          </div>
        )}
      </section>

      <Dialog open={adding} onClose={() => setAdding(false)} title="Add angle manually" wide>
        <p className="mb-3 text-xs text-slate-500">
          Manual angles count toward the history, so the AI won’t repeat them either.
        </p>
        <AngleForm
          submitLabel="Add angle"
          onSubmit={async (v) => {
            const r = await addAngleAction(product.id, v);
            if (!r.ok) return r.error;
            setAngles((a) => [r.data as Angle, ...a]);
            setAdding(false);
            return null;
          }}
        />
      </Dialog>
    </div>
  );
}

function ConsideredRow({
  c,
  productId,
  onSaved,
}: {
  c: Considered;
  productId: string;
  onSaved: (a: Angle) => void;
}) {
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">{c.name}</div>
        <div className="text-xs text-slate-500">{c.oneLiner}</div>
        <div className="bn text-sm">{c.hookBn}</div>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={saved}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const r = await addAngleAction(
            productId,
            {
              name: c.name,
              oneLiner: c.oneLiner,
              hookBn: c.hookBn,
              stage: 'TOF',
              subHeadlineBn: '',
              visualIdea: '',
              proofElement: null,
              ctaBadge: '',
              whyItCouldWin: '',
            },
            'considered',
          );
          setBusy(false);
          if (!r.ok) return toast(r.error, 'error');
          setSaved(true);
          onSaved(r.data as Angle);
        }}
      >
        <Save className="h-3.5 w-3.5" /> {saved ? 'Saved' : 'Save'}
      </Button>
    </li>
  );
}
