'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  inviteAction,
  removeMemberAction,
  revokeInviteAction,
  setMemberRoleAction,
  updateWorkspaceAction,
} from '@/app/actions';
import { Badge, Button, CopyButton, Input, Label, Select, useToast } from './ui';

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

export function MemberRow({
  member,
  canManage,
  isMe,
}: {
  member: { id: string; name: string; email: string; role: 'owner' | 'strategist' };
  canManage: boolean;
  isMe: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <div>
        <div className="text-sm font-medium">
          {member.name} {isMe ? <span className="text-xs text-slate-400">(you)</span> : null}
        </div>
        <div className="text-xs text-slate-500">{member.email}</div>
      </div>
      {canManage ? (
        <div className="flex items-center gap-2">
          <Select
            className="h-8 w-32 text-xs"
            value={member.role}
            onChange={async (e) => {
              const r = await setMemberRoleAction(
                member.id,
                e.target.value as 'owner' | 'strategist',
              );
              if (!r.ok) toast(r.error, 'error');
              router.refresh();
            }}
          >
            <option value="owner">Owner</option>
            <option value="strategist">Strategist</option>
          </Select>
          <Button
            size="sm"
            variant="ghost"
            className="text-red-600"
            onClick={async () => {
              if (!confirm(`Remove ${member.name} from this workspace?`)) return;
              const r = await removeMemberAction(member.id);
              if (!r.ok) return toast(r.error, 'error');
              router.refresh();
            }}
          >
            Remove
          </Button>
        </div>
      ) : (
        <Badge>{member.role}</Badge>
      )}
    </div>
  );
}

export function InviteForm() {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'owner' | 'strategist'>('strategist');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState('');
  return (
    <div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await inviteAction(email, role);
          setBusy(false);
          if (!r.ok) return toast(r.error, 'error');
          const d = r.data as { link: string; sent: boolean };
          setLink(d.link);
          toast(
            d.sent ? `Invite emailed to ${email}` : (r.warning ?? 'Invite created'),
            d.sent ? 'ok' : 'warn',
          );
          setEmail('');
          router.refresh();
        }}
      >
        <Input
          className="w-64"
          type="email"
          required
          placeholder="name@muvance.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Select
          className="w-36"
          value={role}
          onChange={(e) => setRole(e.target.value as 'owner' | 'strategist')}
        >
          <option value="strategist">Strategist</option>
          <option value="owner">Owner</option>
        </Select>
        <Button type="submit" loading={busy}>
          Send invite
        </Button>
      </form>
      {link ? (
        <div className="mt-2 flex items-center gap-2 text-xs">
          <code className="truncate rounded bg-slate-100 px-2 py-1">{link}</code>
          <CopyButton text={link} label="Copy link" />
        </div>
      ) : null}
    </div>
  );
}

export function InviteRow({
  invite,
}: {
  invite: { id: string; email: string; role: string; link: string };
}) {
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="text-sm">
        {invite.email} <Badge>{invite.role}</Badge>{' '}
        <span className="text-xs text-slate-400">pending</span>
      </div>
      <div className="flex gap-1">
        <CopyButton text={invite.link} label="Copy link" />
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            const r = await revokeInviteAction(invite.id);
            if (!r.ok) return toast(r.error, 'error');
            router.refresh();
          }}
        >
          Revoke
        </Button>
      </div>
    </div>
  );
}
