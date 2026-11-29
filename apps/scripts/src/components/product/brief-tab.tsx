'use client';

import { Check, Loader2, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { archiveProductAction, saveBriefAction } from '@/app/actions';
import { BRIEF_FIELDS, briefCompleteness, type BriefField, type Product } from '@/lib/brief';
import { formatsUnlockedBy, type BriefInput } from '@/lib/formats';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, Input, Select, Textarea, useToast } from '../ui';

type Draft = Product;

function ListField({
  value,
  onChange,
  max,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  max?: number;
}) {
  const items = value.length ? value : [''];
  return (
    <div className="space-y-1.5">
      {items.map((item, i) => (
        <div key={i} className="flex gap-1.5">
          <Input
            value={item}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (!max || items.length < max) onChange([...items, '']);
              }
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(items.filter((_, j) => j !== i))}
            aria-label="Remove"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {!max || items.length < max ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...items, ''])}>
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      ) : (
        <p className="text-xs text-slate-500">Max {max}.</p>
      )}
    </div>
  );
}

function levelBadge(f: BriefField) {
  if (f.level === 'required') return <Badge tone="red">Required</Badge>;
  if (f.level === 'cpa') return <Badge tone="amber">For winner rules</Badge>;
  if (f.level === 'recommended') return <Badge tone="blue">Recommended</Badge>;
  if (f.level === 'unlocks') return <Badge tone="slate">Optional</Badge>;
  return <Badge tone="slate">Optional</Badge>;
}

export function BriefTab({ product }: { product: Product }) {
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(product);
  const [state, setState] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const pending = useRef<Partial<Draft>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completeness = useMemo(() => briefCompleteness(draft), [draft]);

  async function flush() {
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length) return;
    setState('saving');
    const clean: Record<string, unknown> = { ...patch };
    for (const k of ['problems', 'benefits', 'objections'] as const) {
      if (k in clean) clean[k] = (clean[k] as string[]).map((s) => s.trim()).filter(Boolean);
    }
    if ('name' in clean && !String(clean.name).trim()) {
      setState('error');
      return toast('The product needs a name.', 'error');
    }
    const r = await saveBriefAction(product.id, clean);
    if (!r.ok) {
      setState('error');
      toast(r.error, 'error');
      return;
    }
    setState(Object.keys(pending.current).length ? 'dirty' : 'saved');
    if (
      'name' in patch ||
      'businessType' in patch ||
      'competitionLevel' in patch ||
      'cpaCapTk' in patch
    )
      router.refresh();
  }

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    pending.current[key] = value;
    setState('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  }

  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length) e.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      if (timer.current) {
        clearTimeout(timer.current);
        void flush();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sections: { title: string; hint?: string; keys: BriefField['level'][] }[] = [
    {
      title: 'The basics',
      hint: 'Required. Every prompt is built from these.',
      keys: ['required', 'cpa'],
    },
    {
      title: 'Proof & details',
      hint: 'Optional, but each one unlocks script formats. Only real information: the AI never invents claims.',
      keys: ['unlocks', 'recommended'],
    },
    { title: 'Reference', keys: ['optional'] },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <div className="space-y-6">
        {sections.map((s) => (
          <Card key={s.title} className="p-5">
            <h2 className="font-semibold">{s.title}</h2>
            {s.hint ? <p className="mt-0.5 text-xs text-slate-500">{s.hint}</p> : null}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {BRIEF_FIELDS.filter((f) => s.keys.includes(f.level)).map((f) => {
                const unlocks = f.level === 'unlocks' ? formatsUnlockedBy(f.key as BriefInput) : [];
                const wide = f.kind === 'textarea' || f.kind === 'list';
                const value = draft[f.key];
                return (
                  <div key={f.key} className={cn(wide && 'md:col-span-2')}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-slate-700">{f.label}</span>
                      {levelBadge(f)}
                    </div>
                    {f.kind === 'text' ? (
                      <Input
                        value={String(value ?? '')}
                        placeholder={f.placeholder}
                        onChange={(e) => set(f.key, e.target.value as never)}
                      />
                    ) : f.kind === 'textarea' ? (
                      <Textarea
                        rows={3}
                        value={String(value ?? '')}
                        placeholder={f.placeholder}
                        onChange={(e) => set(f.key, e.target.value as never)}
                      />
                    ) : f.kind === 'number' ? (
                      <Input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={value == null ? '' : String(value)}
                        onChange={(e) =>
                          set(
                            f.key,
                            (e.target.value === ''
                              ? null
                              : Math.max(0, Math.round(Number(e.target.value)))) as never,
                          )
                        }
                      />
                    ) : f.kind === 'select' ? (
                      <Select
                        value={String(value)}
                        onChange={(e) => set(f.key, e.target.value as never)}
                      >
                        {f.options!.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <ListField
                        value={value as string[]}
                        max={f.max}
                        onChange={(v) => set(f.key, v as never)}
                      />
                    )}
                    {f.key === 'cpaCapTk' ? (
                      <p className="mt-1 text-xs text-slate-500">
                        Each ad should spend at least this much before you call it a winner or
                        loser.
                      </p>
                    ) : null}
                    {unlocks.length ? (
                      <p className="mt-1 text-xs text-slate-500">
                        Unlocks: {unlocks.map((u) => u.name).join(', ')}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </Card>
        ))}
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            className="text-red-600"
            onClick={async () => {
              if (!confirm('Archive this product? It disappears from Today and the client page.'))
                return;
              const r = await archiveProductAction(product.id);
              if (!r.ok) return toast(r.error, 'error');
              router.push(`/clients/${product.clientId}`);
            }}
          >
            Archive product
          </Button>
        </div>
      </div>
      <div>
        <Card className="sticky top-16 p-4 lg:top-6">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">Brief {completeness.percent}%</span>
            <span className="flex items-center gap-1 text-xs text-slate-500">
              {state === 'saving' ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" /> Saving
                </>
              ) : state === 'saved' ? (
                <>
                  <Check className="h-3 w-3" /> Saved
                </>
              ) : state === 'error' ? (
                <span className="text-red-600">Not saved</span>
              ) : (
                'Editing…'
              )}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn(
                'h-full transition-all',
                completeness.requiredDone ? 'bg-emerald-500' : 'bg-amber-400',
              )}
              style={{ width: `${completeness.percent}%` }}
            />
          </div>
          {completeness.missingRequired.length ? (
            <div className="mt-3 text-xs text-slate-600">
              <div className="font-medium">Still needed:</div>
              <ul className="mt-1 list-disc pl-4">
                {completeness.missingRequired.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-xs text-emerald-700">
              The required fields are done. Each optional field you add unlocks more script formats.
            </p>
          )}
          {!draft.cpaCapTk ? (
            <p className="mt-3 text-xs text-amber-700">
              Add a CPA cap to get “not enough spend to judge” warnings.
            </p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
