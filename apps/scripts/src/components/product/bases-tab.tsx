'use client';

import { AlertTriangle, CheckCircle2, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveBaseRowsAction, setActiveBaseAction } from '@/app/actions';
import type { ScriptRow } from '@/db/schema';
import { baseCopy } from '@/lib/copy';
import type { Base } from '@/lib/data/production';
import { postJson, postStream } from '@/lib/stream-client';
import { useSyncedState } from '@/lib/use-synced-state';
import { cn } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  Skeleton,
  Textarea,
  UsageNote,
  useToast,
} from '../ui';

const OPENING = 'এটা হচ্ছে';

function startsRight(rows: ScriptRow[], name: string) {
  return (rows[0]?.spokenLineBn.trim().normalize('NFC') ?? '').startsWith(
    `${OPENING} ${name}`.normalize('NFC'),
  );
}

export function BasesTab({
  product,
  bases: initial,
  briefReady,
}: {
  product: { id: string; name: string };
  bases: Base[];
  briefReady: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [bases, setBases] = useSyncedState(initial);
  const [selected, setSelected] = useState(initial.find((b) => b.isActive)?.id ?? initial[0]?.id);
  const [busy, setBusy] = useState<false | 'new' | 'alt'>(false);
  const [streamRows, setStreamRows] = useState<ScriptRow[]>([]);
  const [usage, setUsage] = useState<{
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  } | null>(null);

  async function generate(alternative: boolean) {
    setBusy(alternative ? 'alt' : 'new');
    setStreamRows([]);
    try {
      const out = await postStream<{
        base: Base;
        usage: { inputTokens: number; outputTokens: number; costUsd: number };
      }>(
        '/api/generate/base',
        { productId: product.id, alternative },
        (e) => e.type === 'partial' && setStreamRows(e.items as ScriptRow[]),
      );
      setBases((b) => [out.base, ...b]);
      setSelected(out.base.id);
      setUsage(out.usage);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Generation failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  const current = bases.find((b) => b.id === selected);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {!bases.length ? (
          <Button
            onClick={() => generate(false)}
            loading={busy === 'new'}
            disabled={!briefReady || Boolean(busy)}
          >
            <Sparkles className="h-4 w-4" /> Generate base + outro
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() => generate(true)}
            loading={busy === 'alt'}
            disabled={!briefReady || Boolean(busy)}
            title="For the monthly base test"
          >
            <Plus className="h-4 w-4" /> Generate alternative base
          </Button>
        )}
        <UsageNote usage={usage} />
        {!briefReady ? (
          <span className="text-xs text-amber-700">Finish the required brief fields first.</span>
        ) : null}
      </div>

      {busy ? (
        <Card className="space-y-2 p-4">
          <div className="text-sm font-medium">Writing the base…</div>
          {streamRows.map((r, i) => (
            <div key={i} className="bn rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="mr-2 text-xs text-slate-500">{r.part}</span>
              {r.spokenLineBn}
            </div>
          ))}
          {Array.from({ length: Math.max(1, 6 - streamRows.length) }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </Card>
      ) : null}

      {!bases.length && !busy ? (
        <EmptyState icon={<Sparkles className="h-8 w-8" />} title="No base yet">
          The base is the fixed body of every talking head video: it starts with “{OPENING}{' '}
          {product.name}…”, explains the product, shows proof and handles the biggest objection. The
          outro is the CTA. Both stay the same in a video test, so only the hook changes.
        </EmptyState>
      ) : null}

      {bases.length ? (
        <div className="grid gap-5 lg:grid-cols-[180px_1fr]">
          <div className="flex gap-2 overflow-x-auto lg:flex-col">
            {bases.map((b) => (
              <button
                key={b.id}
                onClick={() => setSelected(b.id)}
                className={cn(
                  'flex shrink-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm',
                  b.id === selected
                    ? 'border-brand-500 bg-brand-50'
                    : 'border-slate-200 bg-white hover:bg-slate-50',
                )}
              >
                <span className="font-medium">Version {b.version}</span>
                {b.isActive ? <Badge tone="green">Active</Badge> : null}
              </button>
            ))}
          </div>
          {current ? (
            <BaseEditor
              key={current.id + current.version}
              base={current}
              productName={product.name}
              onSaved={(b) => setBases((list) => list.map((x) => (x.id === b.id ? b : x)))}
              onActivate={async () => {
                const r = await setActiveBaseAction(current.id);
                if (!r.ok) return toast(r.error, 'error');
                setBases((list) => list.map((x) => ({ ...x, isActive: x.id === current.id })));
                toast(`Base v${current.version} is now active`);
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function BaseEditor({
  base,
  productName,
  onSaved,
  onActivate,
}: {
  base: Base;
  productName: string;
  onSaved: (b: Base) => void;
  onActivate: () => void;
}) {
  const toast = useToast();
  const [baseRows, setBaseRows] = useState(base.baseRows);
  const [outroRows, setOutroRows] = useState(base.outroRows);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [regen, setRegen] = useState<string | null>(null);
  const ok = startsRight(baseRows, productName);

  async function save() {
    setSaving(true);
    const r = await saveBaseRowsAction(base.id, { baseRows, outroRows });
    setSaving(false);
    if (!r.ok) return toast(r.error, 'error');
    if (r.warning) toast(r.warning, 'warn');
    else toast('Saved');
    setDirty(false);
    onSaved({ ...base, baseRows, outroRows });
  }

  async function regenerate(section: 'base' | 'outro', index: number) {
    if (dirty) {
      toast('Save your edits first, then regenerate the row.', 'warn');
      return;
    }
    setRegen(`${section}${index}`);
    try {
      const out = await postJson<{ row: ScriptRow }>('/api/generate/base-row', {
        baseId: base.id,
        section,
        index,
      });
      const set = section === 'base' ? setBaseRows : setOutroRows;
      const rows = (section === 'base' ? baseRows : outroRows).map((r, i) =>
        i === index ? out.row : r,
      );
      set(rows);
      onSaved({
        ...base,
        baseRows: section === 'base' ? rows : baseRows,
        outroRows: section === 'outro' ? rows : outroRows,
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setRegen(null);
    }
  }

  const table = (
    title: string,
    section: 'base' | 'outro',
    rows: ScriptRow[],
    setRows: (r: ScriptRow[]) => void,
  ) => (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <input
                value={r.part}
                onChange={(e) => {
                  setRows(rows.map((x, j) => (j === i ? { ...x, part: e.target.value } : x)));
                  setDirty(true);
                }}
                className="w-48 rounded border-0 bg-transparent px-0 text-xs font-semibold tracking-wide text-slate-500 uppercase focus:ring-0"
              />
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  loading={regen === `${section}${i}`}
                  onClick={() => regenerate(section, i)}
                  title="Regenerate this row"
                >
                  {regen !== `${section}${i}` ? <RefreshCw className="h-3.5 w-3.5" /> : null}
                  <span className="hidden sm:inline">Regenerate</span>
                </Button>
                {rows.length > 1 ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete row"
                    onClick={() => {
                      setRows(rows.filter((_, j) => j !== i));
                      setDirty(true);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr]">
              {(['spokenLineBn', 'onScreenText', 'broll'] as const).map((k) => (
                <div key={k}>
                  <div className="mb-0.5 text-[11px] text-slate-500">
                    {k === 'spokenLineBn'
                      ? 'Spoken line'
                      : k === 'onScreenText'
                        ? 'On screen'
                        : 'B-roll'}
                  </div>
                  <Textarea
                    rows={k === 'spokenLineBn' ? 3 : 2}
                    className={cn(k !== 'broll' && 'bn', k === 'spokenLineBn' && 'text-[15px]')}
                    value={r[k]}
                    onChange={(e) => {
                      setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)));
                      setDirty(true);
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setRows([...rows, { part: 'New row', spokenLineBn: '', onScreenText: '', broll: '' }]);
            setDirty(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Add row
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Base v{base.version}</h2>
        {base.isActive ? (
          <Badge tone="green">
            <CheckCircle2 className="h-3 w-3" /> Active
          </Badge>
        ) : (
          <Button size="sm" variant="outline" onClick={onActivate}>
            Make active
          </Button>
        )}
        <span className="text-xs text-slate-500">~{base.estDurationSec}s</span>
        <div className="ml-auto flex gap-2">
          <CopyButton text={() => baseCopy(productName, base.version, baseRows, outroRows)} />
          <Button size="sm" onClick={save} disabled={!dirty} loading={saving}>
            Save changes
          </Button>
        </div>
      </div>
      {!ok ? (
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            The base should start with{' '}
            <b className="bn">
              “{OPENING} {productName}…”
            </b>{' '}
            so every intro flows into it.
          </span>
        </div>
      ) : null}
      {table('Base', 'base', baseRows, setBaseRows)}
      {table('Outro / CTA', 'outro', outroRows, setOutroRows)}
    </div>
  );
}
