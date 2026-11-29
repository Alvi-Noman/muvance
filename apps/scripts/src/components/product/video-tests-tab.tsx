'use client';

import {
  AlertTriangle,
  Clapperboard,
  FileDown,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createVideoTestAction,
  markWinningHookAction,
  saveIntroAction,
  setItemResultsAction,
  setVideoTestStatusAction,
} from '@/app/actions';
import type { Intro } from '@/db/schema';
import { introCopy } from '@/lib/copy';
import type { Angle } from '@/lib/data/angles';
import type { Base, VideoTest, VideoTestItem } from '@/lib/data/production';
import { addDays, prettyDay } from '@/lib/dates';
import { postStream } from '@/lib/stream-client';
import { useSyncedState } from '@/lib/use-synced-state';
import { cn, cpaOf, formatTk } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../ui';
import { LowSpendBadge } from './angle-card';

export type TestWithItems = VideoTest & {
  base: Base;
  items: { item: VideoTestItem; angle: Angle }[];
};

export function VideoTestsTab({
  product,
  tests,
  winners,
  bases,
  thisWeek,
  openNew,
  openTest,
}: {
  product: { id: string; name: string; cpaCapTk: number | null };
  tests: TestWithItems[];
  winners: Angle[];
  bases: Base[];
  thisWeek: string;
  openNew: boolean;
  openTest?: string;
}) {
  const [creating, setCreating] = useState(openNew || (!tests.length && winners.length > 0));
  const [selected, setSelected] = useState(openTest ?? tests[0]?.id);
  const current = tests.find((t) => t.id === selected);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setCreating(true)} disabled={creating}>
          <Plus className="h-4 w-4" /> New video test
        </Button>
        {tests.length ? (
          <Select
            className="w-64"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setCreating(false);
            }}
          >
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                Week of {prettyDay(t.weekStart)} · {t.items.length} hooks · {t.status}
              </option>
            ))}
          </Select>
        ) : null}
      </div>

      {creating ? (
        <NewTestWizard
          product={product}
          winners={winners}
          bases={bases}
          thisWeek={thisWeek}
          onCancel={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setSelected(id);
          }}
        />
      ) : current ? (
        <TestDetail key={current.id} test={current} product={product} />
      ) : (
        <EmptyState icon={<Clapperboard className="h-8 w-8" />} title="No video tests yet">
          At the end of the week (Thursday), take this week’s 5–6 daily winner hooks and shoot them
          as talking head videos on the same base and outro. Only the hook changes, so the 3-second
          hook rate tells you which hook delivers best.
        </EmptyState>
      )}
    </div>
  );
}

function NewTestWizard({
  product,
  winners,
  bases,
  thisWeek,
  onCancel,
  onCreated,
}: {
  product: { id: string; name: string };
  winners: Angle[];
  bases: Base[];
  thisWeek: string;
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const weeks = [thisWeek, addDays(thisWeek, -7), addDays(thisWeek, -14)];
  const [week, setWeek] = useState(thisWeek);
  const inWeek = (a: Angle, w: string) =>
    a.testDate != null && a.testDate >= w && a.testDate <= addDays(w, 6);
  const [picked, setPicked] = useState<string[]>(() =>
    winners
      .filter((a) => inWeek(a, thisWeek))
      .map((a) => a.id)
      .slice(0, 8),
  );
  const [baseId, setBaseId] = useState(bases.find((b) => b.isActive)?.id ?? bases[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const sorted = useMemo(
    () =>
      [...winners].sort(
        (a, b) =>
          Number(inWeek(b, week)) - Number(inWeek(a, week)) ||
          (b.testDate ?? '').localeCompare(a.testDate ?? ''),
      ),
    [winners, week],
  );

  if (!bases.length) {
    return (
      <Card className="p-5 text-sm">
        A video test needs a base and outro first.{' '}
        <Link className="font-medium text-brand-600" href={`/products/${product.id}?tab=bases`}>
          Generate the base
        </Link>
      </Card>
    );
  }

  return (
    <Card className="space-y-6 p-5">
      <div>
        <h2 className="font-semibold">1. Pick the week and its winning hooks</h2>
        <div className="mt-2 flex items-center gap-2">
          <Select
            className="w-60"
            value={week}
            onChange={(e) => {
              setWeek(e.target.value);
              setPicked(
                winners
                  .filter((a) => inWeek(a, e.target.value))
                  .map((a) => a.id)
                  .slice(0, 8),
              );
            }}
          >
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week of {prettyDay(w)}
              </option>
            ))}
          </Select>
          <span
            className={cn(
              'text-xs',
              picked.length >= 5 && picked.length <= 6 ? 'text-emerald-700' : 'text-slate-500',
            )}
          >
            {picked.length} selected · 5–6 recommended, max 8
          </span>
        </div>
        {!winners.length ? (
          <p className="mt-3 text-sm text-slate-600">
            No daily winners yet. Mark one daily winner per test day on the Angles tab.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {sorted.map((a) => {
              const on = picked.includes(a.id);
              return (
                <label
                  key={a.id}
                  className={cn(
                    'flex cursor-pointer gap-3 rounded-lg border p-3',
                    on ? 'border-brand-500 bg-brand-50/50' : 'border-slate-200',
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={on}
                    onChange={() =>
                      setPicked((p) =>
                        on ? p.filter((x) => x !== a.id) : p.length >= 8 ? p : [...p, a.id],
                      )
                    }
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{a.name}</span>
                    <span className="bn block text-sm">{a.hookBn}</span>
                    <span className="text-xs text-slate-500">
                      {a.testDate ? prettyDay(a.testDate) : 'no test day'} · CPA{' '}
                      {formatTk(cpaOf(a.spendTk, a.purchases))}
                      {!inWeek(a, week) ? ' · other week' : ''}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>
      <div>
        <h2 className="font-semibold">2. Pick the base</h2>
        <Select className="mt-2 w-60" value={baseId} onChange={(e) => setBaseId(e.target.value)}>
          {bases.map((b) => (
            <option key={b.id} value={b.id}>
              Base v{b.version}
              {b.isActive ? ' (active)' : ''}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={!picked.length || !baseId}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            const r = await createVideoTestAction(product.id, {
              weekStart: week,
              baseId,
              angleIds: picked,
            });
            setBusy(false);
            if (!r.ok) return toast(r.error, 'error');
            router.replace(`/products/${product.id}?tab=tests&test=${r.data}&intros=1`);
            router.refresh();
            onCreated(r.data as string);
          }}
        >
          Create test, then write intros
        </Button>
      </div>
    </Card>
  );
}

function TestDetail({
  test,
  product,
}: {
  test: TestWithItems;
  product: { id: string; name: string; cpaCapTk: number | null };
}) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useSyncedState(test.items);
  const [generating, setGenerating] = useState<string | null>(null);
  const [streamed, setStreamed] = useState<{ angleId: string; spokenIntroBn: string }[]>([]);
  const missingIntros = items.filter((i) => !i.item.intro).length;
  const sp = useSearchParams();
  const autoStarted = useRef(false);

  async function genIntros(itemId?: string) {
    setGenerating(itemId ?? 'all');
    setStreamed([]);
    try {
      await postStream(
        '/api/generate/intros',
        { videoTestId: test.id, itemId },
        (e) => e.type === 'partial' && setStreamed(e.items as never),
      );
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setGenerating(null);
    }
  }

  useEffect(() => {
    if (sp.get('intros') === '1' && !autoStarted.current && missingIntros === items.length) {
      autoStarted.current = true;
      router.replace(`/products/${product.id}?tab=tests&test=${test.id}`, { scroll: false });
      void genIntros();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const withCpa = items.map((i) => ({ ...i, cpa: cpaOf(i.item.spendTk, i.item.purchases) }));
  const bestHook = Math.max(...withCpa.map((i) => i.item.hookRatePct ?? -1));
  const cpas = withCpa.map((i) => i.cpa).filter((x): x is number => x != null);
  const bestCpa = cpas.length ? Math.min(...cpas) : null;
  const winner = items.find((i) => i.item.isWinner);

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">
            Week of {prettyDay(test.weekStart)} · base v{test.base.version} · {items.length} hooks
          </div>
          <div className="text-xs text-slate-500">
            Record base and outro once. Record each intro separately.
          </div>
        </div>
        <Badge
          tone={test.status === 'running' ? 'blue' : test.status === 'done' ? 'green' : 'slate'}
        >
          {test.status}
        </Badge>
        <Button
          size="sm"
          variant="outline"
          disabled={missingIntros > 0}
          onClick={() => window.open(`/api/pdf/shoot-sheet/${test.id}`, '_blank')}
        >
          <FileDown className="h-3.5 w-3.5" /> Shoot sheet PDF
        </Button>
        {test.status === 'draft' ? (
          <Button
            size="sm"
            disabled={missingIntros > 0}
            onClick={async () => {
              const r = await setVideoTestStatusAction(test.id, 'running');
              if (!r.ok) return toast(r.error, 'error');
              router.refresh();
            }}
          >
            <Play className="h-3.5 w-3.5" /> Mark as running
          </Button>
        ) : null}
      </Card>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-semibold">Intros</h2>
          <Button
            size="sm"
            variant={missingIntros ? 'primary' : 'outline'}
            loading={generating === 'all'}
            disabled={Boolean(generating)}
            onClick={() => genIntros()}
          >
            <Sparkles className="h-3.5 w-3.5" />{' '}
            {missingIntros === items.length ? 'Generate intros' : 'Regenerate all intros'}
          </Button>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {items.map((row) => {
            const s = streamed.find((x) => x.angleId === row.angle.id);
            const isGen = generating === 'all' || generating === row.item.id;
            return isGen ? (
              <Card key={row.item.id} className="space-y-2 p-4">
                <div className="text-xs font-semibold text-slate-500">
                  H{row.item.hookIndex} · {row.angle.name}
                </div>
                {s ? (
                  <div className="bn text-[15px]">{s.spokenIntroBn}</div>
                ) : (
                  <Skeleton className="h-16 w-full" />
                )}
                <Skeleton className="h-4 w-2/3" />
              </Card>
            ) : (
              <IntroCard
                key={row.item.id}
                row={row}
                baseFirstLine={test.base.baseRows[0]?.spokenLineBn ?? ''}
                onRegenerate={() => genIntros(row.item.id)}
                onSaved={(intro) =>
                  setItems((list) =>
                    list.map((x) =>
                      x.item.id === row.item.id ? { ...x, item: { ...x.item, intro } } : x,
                    ),
                  )
                }
              />
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Editor map</h2>
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Video</th>
                <th className="px-3 py-2">Edit</th>
                <th className="px-3 py-2">Ad name</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.item.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">Video {i.item.hookIndex}</td>
                  <td className="px-3 py-2">
                    Intro H{i.item.hookIndex} + Base v{test.base.version} + Outro
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{i.item.adName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <div className="mt-2">
          <CopyButton
            label="Copy editor map"
            text={() =>
              items
                .map(
                  (i) =>
                    `Video ${i.item.hookIndex} = Intro H${i.item.hookIndex} + Base v${test.base.version} + Outro → ${i.item.adName}`,
                )
                .join('\n')
            }
          />
        </div>
      </section>

      {test.status !== 'draft' ? (
        <section>
          <h2 className="mb-1 font-semibold">Results</h2>
          <p className="mb-2 text-xs text-slate-500">
            Judge on the 3-second hook rate first, then CPA. Each ad should spend at least 1× the
            CPA cap{product.cpaCapTk ? ` (${formatTk(product.cpaCapTk)})` : ''} before you call it.
          </p>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Hook</th>
                  <th className="px-3 py-2">Spend (Tk)</th>
                  <th className="px-3 py-2">3-sec hook rate %</th>
                  <th className="px-3 py-2">Purchases</th>
                  <th className="px-3 py-2">CPA</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {withCpa.map((i) => (
                  <ResultRow
                    key={i.item.id}
                    row={i}
                    cpa={i.cpa}
                    bestHook={i.item.hookRatePct != null && i.item.hookRatePct === bestHook}
                    bestCpa={i.cpa != null && i.cpa === bestCpa}
                    cpaCap={product.cpaCapTk}
                    onSaved={(r) =>
                      setItems((list) =>
                        list.map((x) =>
                          x.item.id === i.item.id ? { ...x, item: { ...x.item, ...r } } : x,
                        ),
                      )
                    }
                    onWinner={async () => {
                      const low = product.cpaCapTk && (i.item.spendTk ?? 0) < product.cpaCapTk;
                      if (
                        !confirm(
                          `${low ? `This video spent under the CPA cap, so the result may not be reliable.\n\n` : ''}Mark H${i.item.hookIndex} as the winning hook? The other hooks become “video lost”, and the winning talking head script is saved.`,
                        )
                      )
                        return;
                      const r = await markWinningHookAction(i.item.id);
                      if (!r.ok) return toast(r.error, 'error');
                      toast(
                        'Winning talking head script saved. Make variations on the Scripts tab.',
                      );
                      router.push(`/products/${product.id}?tab=scripts&script=${r.data}`);
                      router.refresh();
                    }}
                    isWinner={i.item.isWinner}
                  />
                ))}
              </tbody>
            </table>
          </Card>
          {winner ? (
            <p className="mt-3 text-sm">
              <Trophy className="mr-1 inline h-4 w-4 text-emerald-600" />
              Winning hook:{' '}
              <b>
                H{winner.item.hookIndex} · {winner.angle.name}
              </b>
              .{' '}
              <Link
                className="font-medium text-brand-600"
                href={`/products/${product.id}?tab=scripts`}
              >
                Make format variations
              </Link>
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function IntroCard({
  row,
  baseFirstLine,
  onRegenerate,
  onSaved,
}: {
  row: { item: VideoTestItem; angle: Angle };
  baseFirstLine: string;
  onRegenerate: () => void;
  onSaved: (i: Intro) => void;
}) {
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState<Intro>(
    row.item.intro ?? {
      spokenIntroBn: '',
      onScreenText: '',
      first3SecVisual: '',
      deliveryNote: '',
      estDurationSec: 6,
    },
  );
  const intro = row.item.intro;
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-500">
            H{row.item.hookIndex} · {row.item.adName}
          </div>
          <div className="text-sm font-medium">{row.angle.name}</div>
          <div className="bn text-sm text-slate-600">{row.angle.hookBn}</div>
        </div>
        <div className="flex gap-1">
          {intro ? (
            <CopyButton
              size="icon"
              variant="ghost"
              text={() => introCopy(row.item.hookIndex, row.item.adName, intro)}
            />
          ) : null}
          <Button size="icon" variant="ghost" title="Regenerate this intro" onClick={onRegenerate}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      {!intro && !edit ? (
        <p className="mt-3 text-sm text-slate-500">No intro yet.</p>
      ) : edit ? (
        <div className="mt-3 space-y-2">
          <div>
            <Label>Spoken intro (Bangla)</Label>
            <Textarea
              className="bn"
              rows={3}
              value={v.spokenIntroBn}
              onChange={(e) => setV({ ...v, spokenIntroBn: e.target.value })}
            />
          </div>
          <div>
            <Label>On screen, first 3 seconds</Label>
            <Input
              className="bn"
              value={v.onScreenText}
              onChange={(e) => setV({ ...v, onScreenText: e.target.value })}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <Label>First 3 sec visual</Label>
              <Textarea
                rows={2}
                value={v.first3SecVisual}
                onChange={(e) => setV({ ...v, first3SecVisual: e.target.value })}
              />
            </div>
            <div>
              <Label>Delivery note</Label>
              <Textarea
                rows={2}
                value={v.deliveryNote}
                onChange={(e) => setV({ ...v, deliveryNote: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEdit(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                const r = await saveIntroAction(row.item.id, v);
                if (!r.ok) return toast(r.error, 'error');
                onSaved(v);
                setEdit(false);
              }}
            >
              Save
            </Button>
          </div>
        </div>
      ) : intro ? (
        <div className="mt-3 space-y-2 text-sm">
          <div className="bn rounded-lg bg-slate-50 px-3 py-2 text-[15px]">
            {intro.spokenIntroBn}{' '}
            <span className="text-slate-400">→ {baseFirstLine.slice(0, 28)}…</span>
          </div>
          <div className="text-xs">
            <b className="text-slate-500">On screen: </b>
            <span className="bn">{intro.onScreenText}</span>
          </div>
          <div className="text-xs">
            <b className="text-slate-500">First 3 sec: </b>
            {intro.first3SecVisual}
          </div>
          <div className="text-xs">
            <b className="text-slate-500">Delivery: </b>
            {intro.deliveryNote} · ~{intro.estDurationSec}s
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setV(intro);
              setEdit(true);
            }}
          >
            Edit
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function ResultRow({
  row,
  cpa,
  bestHook,
  bestCpa,
  cpaCap,
  onSaved,
  onWinner,
  isWinner,
}: {
  row: { item: VideoTestItem; angle: Angle };
  cpa: number | null;
  bestHook: boolean;
  bestCpa: boolean;
  cpaCap: number | null;
  onSaved: (r: {
    spendTk: number | null;
    hookRatePct: number | null;
    purchases: number | null;
  }) => void;
  onWinner: () => void;
  isWinner: boolean;
}) {
  const toast = useToast();
  const [spend, setSpend] = useState(row.item.spendTk?.toString() ?? '');
  const [hook, setHook] = useState(row.item.hookRatePct?.toString() ?? '');
  const [purchases, setPurchases] = useState(row.item.purchases?.toString() ?? '');
  const n = (s: string) => (s.trim() === '' ? null : Number(s));
  async function save() {
    const r = {
      spendTk: n(spend),
      hookRatePct: n(hook),
      purchases: n(purchases) == null ? null : Math.round(n(purchases)!),
    };
    if (
      r.spendTk === row.item.spendTk &&
      r.hookRatePct === row.item.hookRatePct &&
      r.purchases === row.item.purchases
    )
      return;
    const res = await setItemResultsAction(row.item.id, r);
    if (!res.ok) return toast(res.error, 'error');
    onSaved(r);
  }
  return (
    <tr className={cn('border-t border-slate-100', isWinner && 'bg-emerald-50/60')}>
      <td className="px-3 py-2">
        <div className="font-medium">
          H{row.item.hookIndex} · {row.angle.name}
        </div>
        <div className="font-mono text-[11px] text-slate-500">{row.item.adName}</div>
      </td>
      <td className="px-3 py-2">
        <Input
          className="w-24"
          type="number"
          value={spend}
          onChange={(e) => setSpend(e.target.value)}
          onBlur={save}
        />
      </td>
      <td className="px-3 py-2">
        <Input
          className={cn('w-20', bestHook && 'border-emerald-500 bg-emerald-50 font-semibold')}
          type="number"
          step="0.1"
          value={hook}
          onChange={(e) => setHook(e.target.value)}
          onBlur={save}
        />
      </td>
      <td className="px-3 py-2">
        <Input
          className="w-20"
          type="number"
          value={purchases}
          onChange={(e) => setPurchases(e.target.value)}
          onBlur={save}
        />
      </td>
      <td className="px-3 py-2">
        <span
          className={cn(
            bestCpa && 'rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800',
          )}
        >
          {formatTk(cpa)}
        </span>
        <div className="mt-1">
          <LowSpendBadge spend={n(spend)} cap={cpaCap} />
        </div>
      </td>
      <td className="px-3 py-2 text-right">
        {isWinner ? (
          <Badge tone="green">
            <Trophy className="h-3 w-3" /> Winner
          </Badge>
        ) : (
          <Button size="sm" variant="outline" onClick={onWinner} disabled={!row.item.intro}>
            {cpaCap && (n(spend) ?? 0) < cpaCap ? (
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            ) : (
              <Trophy className="h-3.5 w-3.5" />
            )}
            Mark winning hook
          </Button>
        )}
      </td>
    </tr>
  );
}
