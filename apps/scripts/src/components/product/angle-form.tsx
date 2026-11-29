'use client';

import { useState } from 'react';
import type { AngleInput } from '@/lib/data/angles';
import { Button, Input, Label, Select, Textarea } from '../ui';

const EMPTY: AngleInput = {
  name: '',
  oneLiner: '',
  stage: 'TOF',
  hookBn: '',
  subHeadlineBn: '',
  visualIdea: '',
  proofElement: null,
  ctaBadge: '',
  whyItCouldWin: '',
};

export function AngleForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Partial<AngleInput>;
  submitLabel: string;
  onSubmit: (v: AngleInput) => Promise<string | null>;
}) {
  const [v, setV] = useState<AngleInput>({ ...EMPTY, ...pick(initial) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AngleInput>(k: K, val: AngleInput[K]) =>
    setV((x) => ({ ...x, [k]: val }));
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await onSubmit({
          ...v,
          proofElement: v.proofElement?.trim() ? v.proofElement : null,
        });
        setBusy(false);
        if (err) setError(err);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <div>
          <Label>Angle name (English, 3–5 words)</Label>
          <Input required value={v.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div>
          <Label>Stage</Label>
          <Select
            value={v.stage}
            onChange={(e) => set('stage', e.target.value as AngleInput['stage'])}
          >
            <option>TOF</option>
            <option>MOF</option>
            <option>BOF</option>
          </Select>
        </div>
      </div>
      <div>
        <Label>One-liner: who + problem/desire + promise</Label>
        <Input value={v.oneLiner} onChange={(e) => set('oneLiner', e.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Hook headline (Bangla, max 8 words)</Label>
          <Input className="bn" value={v.hookBn} onChange={(e) => set('hookBn', e.target.value)} />
        </div>
        <div>
          <Label>Sub-headline (Bangla)</Label>
          <Input
            className="bn"
            value={v.subHeadlineBn}
            onChange={(e) => set('subHeadlineBn', e.target.value)}
          />
        </div>
      </div>
      <div>
        <Label>Visual idea</Label>
        <Textarea
          rows={2}
          value={v.visualIdea}
          onChange={(e) => set('visualIdea', e.target.value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Proof element (only real proof)</Label>
          <Input
            value={v.proofElement ?? ''}
            onChange={(e) => set('proofElement', e.target.value)}
          />
        </div>
        <div>
          <Label>CTA badge (Bangla)</Label>
          <Input
            className="bn"
            value={v.ctaBadge}
            onChange={(e) => set('ctaBadge', e.target.value)}
          />
        </div>
      </div>
      <div>
        <Label>Why it could win</Label>
        <Input value={v.whyItCouldWin} onChange={(e) => set('whyItCouldWin', e.target.value)} />
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function pick(a?: Partial<AngleInput>): Partial<AngleInput> {
  if (!a) return {};
  const keys = Object.keys(EMPTY) as (keyof AngleInput)[];
  return Object.fromEntries(keys.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
}
