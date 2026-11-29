'use client';

import {
  Check,
  ClipboardPaste,
  FileDown,
  Lock,
  Pencil,
  RefreshCw,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { deleteVariationAction, editVariationAction, pasteScriptAction } from '@/app/actions';
import type { VariationRow } from '@/db/schema';
import { variationCopy } from '@/lib/copy';
import type { ScriptVariation, WinningScript } from '@/lib/data/production';
import {
  FORMATS,
  GENERATION_INPUT_PROMPTS,
  generationInputsOf,
  getFormat,
  INPUT_LABELS,
  missingBriefInputs,
  TALENT_LABEL,
  type BriefInput,
  type Format,
  type Stage,
} from '@/lib/formats';
import { recommendFormats } from '@/lib/recommend';
import { postStream } from '@/lib/stream-client';
import { useSyncedState } from '@/lib/use-synced-state';
import { cn } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  Dialog,
  EmptyState,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
  UsageNote,
  useToast,
} from '../ui';
import { STAGE_TONE } from './angle-card';

type Usage = { inputTokens: number; outputTokens: number; costUsd: number };

export function ScriptsTab({
  product,
  brief,
  scripts,
  selectedScriptId,
  variations: initialVariations,
}: {
  product: { id: string; name: string; competitionLevel: 'has_competition' | 'no_competition' };
  brief: Record<BriefInput, string>;
  scripts: WinningScript[];
  selectedScriptId?: string;
  variations: ScriptVariation[];
}) {
  const router = useRouter();
  const toast = useToast();
  const script = scripts.find((s) => s.id === selectedScriptId) ?? scripts[0];
  const [variations, setVariations] = useSyncedState(initialVariations);

  const generatedIds = useMemo(() => [...new Set(variations.map((v) => v.formatId))], [variations]);
  const recommended = useMemo(
    () =>
      recommendFormats({
        competitionLevel: product.competitionLevel,
        brief,
        alreadyGenerated: generatedIds,
      }),
    // Recommend once per script, not after every generation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [product.competitionLevel, brief, script?.id],
  );
  const [picked, setPicked] = useSyncedState(
    recommended,
    (recs) => new Map<number, Record<string, string>>(recs.map((r) => [r.format.id, {}])),
  );

  const [constraints, setConstraints] = useState('');
  const [busy, setBusy] = useState<number[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [pasting, setPasting] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [effort, setEffort] = useState('');
  const [talent, setTalent] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);

  const missingFor = (f: Format) => missingBriefInputs(f, brief);

  async function run(requests: { formatId: number; extraInputs: Record<string, string> }[]) {
    if (!script) return;
    const missing = requests.flatMap((r) =>
      generationInputsOf(getFormat(r.formatId))
        .filter((k) => !r.extraInputs[k]?.trim())
        .map((k) => `${getFormat(r.formatId).name}: ${INPUT_LABELS[k]}`),
    );
    if (missing.length) return toast(`Fill in: ${missing.join(', ')}`, 'warn');
    setBusy((b) => [...b, ...requests.map((r) => r.formatId)]);
    const total: Usage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
    try {
      await postStream(
        '/api/generate/variations',
        { winningScriptId: script.id, formats: requests, constraints },
        (e) => {
          if (e.type === 'partial') {
            const { variation, usage: u } = e.items[0] as {
              variation: ScriptVariation;
              usage: Usage;
            };
            setVariations((v) => [variation, ...v]);
            setBusy((b) => b.filter((x) => x !== variation.formatId));
            total.inputTokens += u.inputTokens;
            total.outputTokens += u.outputTokens;
            total.costUsd += u.costUsd;
            setUsage({ ...total });
          }
          if (e.type === 'status') {
            const [id, ...msg] = e.message.split(':');
            setBusy((b) => b.filter((x) => x !== Number(id)));
            toast(`${getFormat(Number(id)).name}: ${msg.join(':')}`, 'error');
          }
        },
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Generation failed', 'error');
    } finally {
      setBusy((b) => b.filter((x) => !requests.some((r) => r.formatId === x)));
    }
  }

  const latestByFormat = useMemo(() => {
    const m = new Map<number, ScriptVariation[]>();
    for (const v of variations) m.set(v.formatId, [...(m.get(v.formatId) ?? []), v]);
    for (const list of m.values()) list.sort((a, b) => b.version - a.version);
    return m;
  }, [variations]);

  const shown = FORMATS.filter(
    (f) =>
      (!effort || f.effort === effort) &&
      (!talent || f.talent === talent) &&
      (!availableOnly || !missingFor(f).length),
  );

  return (
    <div className="space-y-6">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <Label>1. Source: the winning talking head script</Label>
            {scripts.length ? (
              <Select
                value={script?.id}
                onChange={(e) =>
                  router.replace(`/products/${product.id}?tab=scripts&script=${e.target.value}`)
                }
              >
                {scripts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.source === 'video_test' ? '🏆 ' : ''}
                    {s.title}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="text-sm text-slate-500">
                No winning script yet. Mark a winning hook in a video test, or paste any talking
                head script.
              </p>
            )}
          </div>
          <Button variant="outline" onClick={() => setPasting(true)}>
            <ClipboardPaste className="h-4 w-4" /> Paste a script
          </Button>
        </div>
        {script ? <ScriptPreview script={script} /> : null}
      </Card>

      {!script ? (
        <EmptyState
          icon={<Wand2 className="h-8 w-8" />}
          title="Turn a winning script into many formats"
        >
          Once a video test finds the winning hook, its talking head script (intro + base + outro)
          appears here. Pick formats (UGC selfie, mini skit, before/after…) and each one is
          rewritten with the same angle, claims, offer and CTA.
        </EmptyState>
      ) : (
        <>
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">2. Recommended 5</h2>
              <span className="text-xs text-slate-500">
                {picked.size} format{picked.size === 1 ? '' : 's'} selected
              </span>
            </div>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {recommended.map((r) => (
                <FormatTile
                  key={r.format.id}
                  f={r.format}
                  reason={r.reason}
                  picked={picked}
                  setPicked={setPicked}
                  missing={missingFor(r.format)}
                  generated={generatedIds.includes(r.format.id)}
                  recommended
                />
              ))}
              {!recommended.length ? (
                <p className="text-sm text-slate-500">
                  Every available format has been generated for this script.
                </p>
              ) : null}
            </div>
          </section>

          <section>
            <button
              className="mb-2 text-sm font-semibold text-brand-700"
              onClick={() => setShowAll((s) => !s)}
            >
              {showAll ? 'Hide' : 'Browse'} all {FORMATS.length} formats
            </button>
            {showAll ? (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Select
                    className="w-40"
                    value={effort}
                    onChange={(e) => setEffort(e.target.value)}
                  >
                    <option value="">Any effort</option>
                    <option value="low">Low effort</option>
                    <option value="medium">Medium effort</option>
                    <option value="high">High effort</option>
                  </Select>
                  <Select
                    className="w-40"
                    value={talent}
                    onChange={(e) => setTalent(e.target.value)}
                  >
                    <option value="">Any talent</option>
                    <option value="none">No talent</option>
                    <option value="one">1 person</option>
                    <option value="two_plus">2+ people</option>
                  </Select>
                  <label className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={availableOnly}
                      onChange={(e) => setAvailableOnly(e.target.checked)}
                    />{' '}
                    Available now
                  </label>
                </div>
                {(['TOF', 'MOF', 'BOF'] as Stage[]).map((stage) => {
                  const list = shown.filter((f) => f.stage[0] === stage);
                  if (!list.length) return null;
                  return (
                    <div key={stage} className="mb-4">
                      <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        {stage === 'TOF'
                          ? 'TOF · awareness'
                          : stage === 'MOF'
                            ? 'MOF · consideration & proof'
                            : 'BOF · conversion'}
                      </h3>
                      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                        {list.map((f) => (
                          <FormatTile
                            key={f.id}
                            f={f}
                            picked={picked}
                            setPicked={setPicked}
                            missing={missingFor(f)}
                            generated={generatedIds.includes(f.id)}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </>
            ) : null}
          </section>

          <section className="space-y-2">
            <Label>3. Constraints (optional)</Label>
            <Input
              placeholder="e.g. no female talent, home location only"
              value={constraints}
              onChange={(e) => setConstraints(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                disabled={!picked.size || busy.length > 0}
                loading={busy.length > 0}
                onClick={() =>
                  run(
                    [...picked.entries()].map(([formatId, extraInputs]) => ({
                      formatId,
                      extraInputs,
                    })),
                  )
                }
              >
                <Sparkles className="h-4 w-4" /> Generate {picked.size} variation
                {picked.size === 1 ? '' : 's'}
              </Button>
              <UsageNote usage={usage} />
            </div>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">Variations</h2>
              {variations.length ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(`/api/pdf/scripts?scriptId=${script.id}`, '_blank')}
                >
                  <FileDown className="h-3.5 w-3.5" /> Export all as one PDF
                </Button>
              ) : null}
            </div>
            <div className="space-y-4">
              {busy.map((id) => (
                <Card key={`busy-${id}`} className="space-y-2 p-4">
                  <div className="text-sm font-semibold">{getFormat(id).name}</div>
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-24 w-full" />
                </Card>
              ))}
              {[...latestByFormat.entries()]
                .filter(([id]) => !busy.includes(id))
                .map(([formatId, versions]) => (
                  <VariationCard
                    key={formatId}
                    versions={versions}
                    scriptId={script.id}
                    onRegenerate={() => run([{ formatId, extraInputs: versions[0]!.extraInputs }])}
                    onChanged={(v) => setVariations((list) => [v, ...list])}
                    onDeleted={(id) => setVariations((list) => list.filter((x) => x.id !== id))}
                  />
                ))}
              {!variations.length && !busy.length ? (
                <p className="text-sm text-slate-500">Nothing generated for this script yet.</p>
              ) : null}
            </div>
          </section>
        </>
      )}

      <PasteDialog open={pasting} onClose={() => setPasting(false)} productId={product.id} />
    </div>
  );
}

function ScriptPreview({ script }: { script: WinningScript }) {
  const [open, setOpen] = useState(false);
  const s = script.fullScript;
  return (
    <div className="mt-3">
      <button className="text-xs font-medium text-brand-700" onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide script' : 'Show script'}
      </button>
      {open ? (
        <div className="bn mt-2 max-h-80 space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-wrap">
          {s.pasted ? (
            s.pasted
          ) : (
            <>
              {s.intro.map((r, i) => (
                <p key={`i${i}`}>
                  <b>Intro: </b>
                  {r.spokenLineBn}
                </p>
              ))}
              {s.base.map((r, i) => (
                <p key={`b${i}`}>{r.spokenLineBn}</p>
              ))}
              {s.outro.map((r, i) => (
                <p key={`o${i}`} className="text-slate-700">
                  {r.spokenLineBn}
                </p>
              ))}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function FormatTile({
  f,
  reason,
  picked,
  setPicked,
  missing,
  generated,
  recommended,
}: {
  f: Format;
  reason?: string;
  picked: Map<number, Record<string, string>>;
  setPicked: (
    fn: (m: Map<number, Record<string, string>>) => Map<number, Record<string, string>>,
  ) => void;
  missing: BriefInput[];
  generated: boolean;
  recommended?: boolean;
}) {
  const on = picked.has(f.id);
  const locked = missing.length > 0;
  const extras = generationInputsOf(f);
  const toggle = () => {
    if (locked) return;
    setPicked((m) => {
      const next = new Map(m);
      if (next.has(f.id)) next.delete(f.id);
      else next.set(f.id, {});
      return next;
    });
  };
  return (
    <div
      className={cn(
        'rounded-xl border p-3 transition-colors',
        locked
          ? 'border-slate-200 bg-slate-50 opacity-60'
          : on
            ? 'border-brand-500 bg-brand-50/50'
            : 'border-slate-200 bg-white hover:border-slate-300',
      )}
    >
      <button
        type="button"
        onClick={toggle}
        disabled={locked}
        className="flex w-full items-start gap-2.5 text-left"
      >
        <span
          className={cn(
            'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
            on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white',
          )}
        >
          {locked ? (
            <Lock className="h-2.5 w-2.5 text-slate-400" />
          ) : on ? (
            <Check className="h-3 w-3" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium">{f.name}</span>
            {recommended ? <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> : null}
            {generated ? <Badge tone="green">Done</Badge> : null}
          </span>
          <span className="mt-0.5 block text-xs text-slate-600">{f.description}</span>
          <span className="mt-1.5 flex flex-wrap gap-1">
            {f.stage.map((s) => (
              <Badge key={s} tone={STAGE_TONE[s]}>
                {s}
              </Badge>
            ))}
            <Badge>{f.length}</Badge>
            <Badge>{f.effort} effort</Badge>
            <Badge>{TALENT_LABEL[f.talent]}</Badge>
          </span>
          {reason ? <span className="mt-1.5 block text-xs text-brand-700">{reason}</span> : null}
          {locked ? (
            <span className="mt-1.5 block text-xs font-medium text-amber-700">
              Needs: {missing.map((k) => INPUT_LABELS[k]).join(', ')} (add it to the brief)
            </span>
          ) : null}
        </span>
      </button>
      {on && extras.length ? (
        <div className="mt-2 space-y-2 pl-6">
          {extras.map((k) => (
            <div key={k}>
              <Label>{GENERATION_INPUT_PROMPTS[k]}</Label>
              <Textarea
                rows={k === 'realChats' || k === 'liveNotes' || k === 'customerVideo' ? 4 : 2}
                value={picked.get(f.id)?.[k] ?? ''}
                onChange={(e) =>
                  setPicked((m) => {
                    const next = new Map(m);
                    next.set(f.id, { ...(next.get(f.id) ?? {}), [k]: e.target.value });
                    return next;
                  })
                }
              />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function VariationCard({
  versions,
  scriptId,
  onRegenerate,
  onChanged,
  onDeleted,
}: {
  versions: ScriptVariation[];
  scriptId: string;
  onRegenerate: () => void;
  onChanged: (v: ScriptVariation) => void;
  onDeleted: (id: string) => void;
}) {
  const toast = useToast();
  const [versionId, setVersionId] = useSyncedState(versions, (list) => list[0]!.id);
  const v = versions.find((x) => x.id === versionId) ?? versions[0]!;
  const f = getFormat(v.formatId);
  const [editing, setEditing] = useState(false);
  const [cast, setCast] = useSyncedState(v, (x) => x.castLocationProps);
  const [rows, setRows] = useSyncedState<ScriptVariation, VariationRow[]>(v, (x) => x.rows);

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="font-semibold">{f.name}</h3>
            {f.stage.map((s) => (
              <Badge key={s} tone={STAGE_TONE[s]}>
                {s}
              </Badge>
            ))}
            <span className="text-xs text-slate-500">~{v.estDurationSec}s</span>
          </div>
          {!editing ? <p className="mt-1 text-sm text-slate-700">{v.castLocationProps}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {versions.length > 1 ? (
            <Select
              className="h-8 w-20 text-xs"
              value={versionId}
              onChange={(e) => setVersionId(e.target.value)}
            >
              {versions.map((x) => (
                <option key={x.id} value={x.id}>
                  v{x.version}
                </option>
              ))}
            </Select>
          ) : null}
          <CopyButton text={() => variationCopy(f.name, v.castLocationProps, v.rows)} />
          <Button size="sm" variant="outline" onClick={() => setEditing((e) => !e)}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
          <Button size="sm" variant="outline" onClick={onRegenerate}>
            <RefreshCw className="h-3.5 w-3.5" /> Regenerate
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              window.open(`/api/pdf/scripts?scriptId=${scriptId}&ids=${v.id}`, '_blank')
            }
          >
            <FileDown className="h-3.5 w-3.5" /> PDF
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Delete version"
            onClick={async () => {
              if (!confirm(`Delete v${v.version} of ${f.name}?`)) return;
              const r = await deleteVariationAction(v.id);
              if (!r.ok) return toast(r.error, 'error');
              onDeleted(v.id);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {editing ? (
        <div className="mt-3 space-y-2">
          <div>
            <Label>Cast · Location · Props</Label>
            <Input value={cast} onChange={(e) => setCast(e.target.value)} />
          </div>
          {rows.map((r, i) => (
            <div
              key={i}
              className="grid gap-2 rounded-lg border border-slate-200 p-2 md:grid-cols-[70px_100px_2fr_1fr_1fr]"
            >
              {(['time', 'speaker', 'spokenLineBn', 'onScreenText', 'shot'] as const).map((k) => (
                <Textarea
                  key={k}
                  rows={k === 'time' || k === 'speaker' ? 1 : 3}
                  className={cn(
                    'min-h-9 text-sm',
                    (k === 'spokenLineBn' || k === 'onScreenText') && 'bn',
                  )}
                  value={r[k]}
                  onChange={(e) =>
                    setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))
                  }
                />
              ))}
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                const r = await editVariationAction(v.id, { castLocationProps: cast, rows });
                if (!r.ok) return toast(r.error, 'error');
                onChanged(r.data as ScriptVariation);
                setEditing(false);
                toast('Saved as a new version');
              }}
            >
              Save as new version
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Phone: stacked rows. Desktop: a table. */}
          <div className="mt-3 space-y-2 md:hidden">
            {v.rows.map((r, i) => (
              <div key={i} className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="text-xs font-semibold text-slate-500">
                  {r.time} · {r.speaker}
                </div>
                {r.spokenLineBn ? (
                  <div className="bn mt-1 text-[15px]">{r.spokenLineBn}</div>
                ) : null}
                {r.onScreenText ? (
                  <div className="mt-1 text-xs">
                    <b className="text-slate-500">On screen: </b>
                    <span className="bn">{r.onScreenText}</span>
                  </div>
                ) : null}
                <div className="mt-1 text-xs text-slate-600">{r.shot}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">Time</th>
                  <th className="py-2 pr-3 font-medium">Who speaks</th>
                  <th className="py-2 pr-3 font-medium">Spoken line</th>
                  <th className="py-2 pr-3 font-medium">On-screen text</th>
                  <th className="py-2 font-medium">Shot / visual</th>
                </tr>
              </thead>
              <tbody>
                {v.rows.map((r, i) => (
                  <tr key={i} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-3 text-xs whitespace-nowrap text-slate-500">{r.time}</td>
                    <td className="py-2 pr-3 text-xs">{r.speaker}</td>
                    <td className="bn py-2 pr-3 text-[15px]">{r.spokenLineBn}</td>
                    <td className="bn py-2 pr-3">{r.onScreenText}</td>
                    <td className="py-2 text-xs text-slate-600">{r.shot}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

function PasteDialog({
  open,
  onClose,
  productId,
}: {
  open: boolean;
  onClose: () => void;
  productId: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title="Paste a talking head script" wide>
      <div className="space-y-3">
        <div>
          <Label>Title</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Old winner from October"
          />
        </div>
        <div>
          <Label>The full script (intro + base + outro)</Label>
          <Textarea
            className="bn"
            rows={12}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className="flex justify-end">
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const r = await pasteScriptAction(productId, title, text);
              setBusy(false);
              if (!r.ok) return toast(r.error, 'error');
              onClose();
              router.replace(`/products/${productId}?tab=scripts&script=${r.data}`);
              router.refresh();
            }}
          >
            Use this script
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
