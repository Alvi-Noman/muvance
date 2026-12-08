import { useState } from 'react';
import { ArrowRight, Handshake, LayoutGrid } from 'lucide-react';
import { jobRoleLabels, type JobRole } from '@muvance/shared';
import { cn } from '@/lib/cn';
import { boardsOf, getState, setJobRole, useStore } from '@/lib/store';
import { setUi } from '@/lib/ui-state';
import { Button, LogoMark } from '@/ui';

const choices: { role: JobRole; icon: React.ReactNode; text: string }[] = [
  {
    role: 'digital_marketer',
    icon: <LayoutGrid className="size-5" />,
    text: 'A board for each client you handle, with their tasks at a glance.',
  },
  {
    role: 'bde',
    icon: <Handshake className="size-5" />,
    text: 'Your own to-do list, with your CRM follow-ups and calls for today on top.',
  },
];

/** The first time someone opens To-do: what do you do here? */
export function RolePicker() {
  const me = useStore((s) => s.me);
  const [role, setRole] = useState<JobRole | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="animate-fade-up w-full max-w-[460px] rounded-3xl bg-white p-7 shadow-[0_1px_3px_rgba(0,0,0,0.06),0_12px_40px_-12px_rgba(0,0,0,0.12)] ring-1 ring-line sm:p-9">
        <span className="inline-flex size-10 items-center justify-center rounded-xl bg-ink text-white">
          <LogoMark className="w-6" />
        </span>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">
          Welcome{me ? `, ${me.name.split(' ')[0]}` : ''}
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Select your role. You can change it later in Settings.
        </p>
        <div className="mt-6 space-y-2.5">
          {choices.map((c) => (
            <button
              key={c.role}
              onClick={() => setRole(c.role)}
              className={cn(
                'flex w-full items-start gap-3.5 rounded-2xl p-4 text-left ring-1 transition',
                role === c.role ? 'bg-accent-soft ring-2 ring-accent' : 'ring-line hover:bg-canvas',
              )}
            >
              <span
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-xl',
                  role === c.role ? 'bg-accent text-white' : 'bg-canvas text-ink',
                )}
              >
                {c.icon}
              </span>
              <span>
                <span className="block font-semibold">{jobRoleLabels[c.role]}</span>
                <span className="mt-0.5 block text-[13px] text-muted">{c.text}</span>
              </span>
            </button>
          ))}
        </div>
        <Button
          className="mt-6 h-11 w-full"
          disabled={!role || saving}
          onClick={async () => {
            if (!role) return;
            setSaving(true);
            await setJobRole(role);
            // A new marketer starts by adding their first client.
            const st = getState();
            if (
              role === 'digital_marketer' &&
              st.me &&
              !st.canSeeTeam &&
              !boardsOf(st, st.me.id).length
            ) {
              setUi({ boardId: 'new', newBoardOwner: st.me.id });
            }
          }}
        >
          Continue <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
