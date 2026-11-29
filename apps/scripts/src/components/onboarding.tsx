'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { acceptInviteAction, createWorkspaceAction } from '@/app/actions';
import { Button, Input, Label } from './ui';

export function OnboardingForm({
  invites,
}: {
  invites: { token: string; workspaceName: string }[];
}) {
  const router = useRouter();
  const [name, setName] = useState(invites.length ? '' : 'Muvance');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  async function join(token: string) {
    setBusy(token);
    const r = await acceptInviteAction(token);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    router.replace('/');
    router.refresh();
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy('create');
    const r = await createWorkspaceAction(name);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    router.replace('/');
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {invites.map((i) => (
        <div
          key={i.token}
          className="flex items-center justify-between gap-3 rounded-lg border border-brand-100 bg-brand-50 px-3 py-2.5"
        >
          <span className="text-sm">
            Invited to <b>{i.workspaceName}</b>
          </span>
          <Button size="sm" onClick={() => join(i.token)} loading={busy === i.token}>
            Join
          </Button>
        </div>
      ))}
      <form onSubmit={create} className="space-y-3">
        <div>
          <Label htmlFor="ws">
            {invites.length ? 'Or create a new workspace' : 'Workspace name'}
          </Label>
          <Input
            id="ws"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Muvance"
          />
        </div>
        <Button
          type="submit"
          variant={invites.length ? 'outline' : 'primary'}
          className="w-full"
          loading={busy === 'create'}
        >
          Create workspace
        </Button>
      </form>
      {error ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}
    </div>
  );
}
