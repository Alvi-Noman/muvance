'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { updateWorkspaceAction } from '@/app/actions';
import { Button, Input, Label, Select, useToast } from './ui';

const DAYS = [
  ['SAT', 'Saturday'],
  ['SUN', 'Sunday'],
  ['MON', 'Monday'],
  ['TUE', 'Tuesday'],
  ['WED', 'Wednesday'],
  ['THU', 'Thursday'],
  ['FRI', 'Friday'],
];

export function WorkspaceForm({
  name: n,
  weekStartDay: w,
  disabled,
}: {
  name: string;
  weekStartDay: string;
  disabled: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(n);
  const [week, setWeek] = useState(w);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await updateWorkspaceAction({ name, weekStartDay: week });
        setBusy(false);
        if (!r.ok) return toast(r.error, 'error');
        toast('Saved');
        router.refresh();
      }}
    >
      <div>
        <Label>Name</Label>
        <Input value={name} disabled={disabled} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <Label>Week starts on</Label>
        <Select value={week} disabled={disabled} onChange={(e) => setWeek(e.target.value)}>
          {DAYS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <p className="mt-1 text-xs text-slate-500">
          Daily angle tests run on the first 5 days; the video test is built on day 6.
        </p>
      </div>
      {!disabled ? (
        <Button type="submit" size="sm" loading={busy}>
          Save
        </Button>
      ) : (
        <p className="text-xs text-slate-500">Only owners can change these.</p>
      )}
    </form>
  );
}
