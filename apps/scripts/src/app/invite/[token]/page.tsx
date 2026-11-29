import Link from 'next/link';
import { AuthShell } from '@/components/auth-form';
import { OnboardingForm } from '@/components/onboarding';
import { inviteByToken } from '@/lib/data/workspace';
import { getUser } from '@/lib/session';

export const metadata = { title: 'Invite' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await inviteByToken(token);
  if (!row) {
    return (
      <AuthShell
        title="Invite not valid"
        subtitle="This invite has expired or was already used. Ask the owner for a new one."
      >
        <Link className="text-sm font-medium text-brand-600" href="/">
          Go to Script Studio
        </Link>
      </AuthShell>
    );
  }
  const user = await getUser();
  const next = `/invite/${token}`;
  const q = `?next=${encodeURIComponent(next)}&email=${encodeURIComponent(row.invite.email)}`;
  if (!user) {
    return (
      <AuthShell
        title={`Join ${row.workspaceName}`}
        subtitle={`This invite is for ${row.invite.email}.`}
      >
        <div className="flex flex-col gap-2">
          <Link
            href={`/sign-up${q}`}
            className="rounded-lg bg-brand-600 px-4 py-2.5 text-center text-sm font-medium text-white"
          >
            Create an account
          </Link>
          <Link
            href={`/sign-in${q}`}
            className="rounded-lg border border-slate-200 px-4 py-2.5 text-center text-sm font-medium"
          >
            I already have an account
          </Link>
        </div>
      </AuthShell>
    );
  }
  if (user.email.toLowerCase() !== row.invite.email) {
    return (
      <AuthShell
        title="Wrong account"
        subtitle={`This invite is for ${row.invite.email}, but you’re signed in as ${user.email}.`}
      >
        <p className="text-sm text-slate-600">Sign out and sign in with {row.invite.email}.</p>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={`Join ${row.workspaceName}`} subtitle={`You’ll join as ${row.invite.role}.`}>
      <OnboardingForm invites={[{ token, workspaceName: row.workspaceName }]} />
    </AuthShell>
  );
}
