import { Bell, BellRing, Check, Play, Square, Volume2, Smartphone } from 'lucide-react';
import { jobRoleLabels, jobRoles } from '@muvance/shared';
import { cn } from '@/lib/cn';
import {
  ringtoneLabels,
  ringtones,
  updateSettings,
  useSettings,
  type Settings,
} from '@/lib/settings';
import { chime, isRinging, previewRingtone, stopRinging } from '@/lib/sound';
import { setJobRole, useStore } from '@/lib/store';
import { setUi, toast, useUi } from '@/lib/ui-state';
import { Sheet } from '@/ui';
import { useAlertsState } from './Header';

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
      {hint && <p className="mt-0.5 text-[13px] text-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Toggle({
  on,
  onChange,
  label,
  hint,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left"
      role="switch"
      aria-checked={on}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-[12.5px] text-muted">{hint}</span>}
      </span>
      <span
        className={cn(
          'relative h-6 w-10 shrink-0 rounded-full transition',
          on ? 'bg-accent' : 'bg-stone-300',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition',
            on && 'translate-x-4',
          )}
        />
      </span>
    </button>
  );
}

const lengths: { value: Settings['ringSeconds']; label: string }[] = [
  { value: 30, label: '30 sec' },
  { value: 60, label: '1 min' },
  { value: 120, label: '2 min' },
  { value: 0, label: 'Until I stop it' },
];

/** Alert sounds (this device), alerts with the app closed, and your role. */
export function SettingsSheet() {
  const open = useUi((s) => s.settingsOpen);
  const settings = useSettings();
  const jobRole = useStore((s) => s.jobRole);
  const alerts = useAlertsState();
  const close = () => {
    stopRinging();
    setUi({ settingsOpen: false });
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={<h2 className="text-lg font-semibold tracking-tight">Settings</h2>}
    >
      <div className="space-y-8 pt-1">
        <Section
          title="Ringtone"
          hint="Tasks set to ring sound like a phone call when their time comes, until you stop them."
        >
          <div className="space-y-1.5">
            {ringtones.map((tone) => (
              <div
                key={tone}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 transition',
                  settings.ringtone === tone ? 'bg-accent-soft ring-accent/40' : 'ring-line',
                )}
              >
                <button
                  onClick={() => {
                    updateSettings({ ringtone: tone });
                    previewRingtone(tone);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left text-sm font-medium"
                >
                  <span
                    className={cn(
                      'flex size-5 items-center justify-center rounded-full border-[1.5px]',
                      settings.ringtone === tone
                        ? 'border-accent bg-accent text-white'
                        : 'border-stone-300',
                    )}
                  >
                    {settings.ringtone === tone && <Check className="size-3 stroke-[3]" />}
                  </span>
                  {ringtoneLabels[tone]}
                </button>
                <button
                  onClick={() => (isRinging() ? stopRinging() : previewRingtone(tone))}
                  className="rounded-lg p-1.5 text-muted hover:bg-white hover:text-ink"
                  aria-label={`Play ${ringtoneLabels[tone]}`}
                >
                  <Play className="size-4" />
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={stopRinging}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[13px] text-muted hover:text-ink"
          >
            <Square className="size-3.5" /> Stop the sound
          </button>

          <p className="mt-5 mb-2 text-sm font-medium">How long it rings</p>
          <div className="flex flex-wrap gap-1.5">
            {lengths.map((l) => (
              <button
                key={l.value}
                onClick={() => updateSettings({ ringSeconds: l.value })}
                className={cn(
                  'rounded-full px-3 py-1.5 text-[13px] ring-1 transition',
                  settings.ringSeconds === l.value
                    ? 'bg-ink font-medium text-white ring-ink'
                    : 'ring-line hover:bg-canvas',
                )}
              >
                {l.label}
              </button>
            ))}
          </div>

          <label className="mt-5 flex items-center gap-3">
            <Volume2 className="size-4 text-muted" />
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.1}
              value={settings.volume}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
              onPointerUp={() => previewRingtone(settings.ringtone)}
              className="flex-1 accent-[#2f5bff]"
              aria-label="Volume"
            />
          </label>
        </Section>

        <Section title="Which tasks ring">
          <div className="divide-y divide-line">
            <div className="flex items-start gap-3 px-1 py-2">
              <BellRing className="mt-0.5 size-4 text-accent" />
              <p className="text-[13px] text-muted">
                Open a task and choose <span className="font-medium text-ink">Ring</span> under
                Alert. Those always ring.
              </p>
            </div>
            <Toggle
              on={settings.ringUrgent}
              onChange={(ringUrgent) => updateSettings({ ringUrgent })}
              label="Urgent tasks ring too"
            />
            <Toggle
              on={settings.ringAll}
              onChange={(ringAll) => updateSettings({ ringAll })}
              label="Every task with a time rings"
            />
            <Toggle
              on={settings.chime}
              onChange={(on) => {
                updateSettings({ chime: on });
                if (on) chime();
              }}
              label="Chime for other alerts"
              hint="A short sound for tasks that don't ring."
            />
          </div>
          <p className="mt-2 text-[12px] text-muted">These sound settings are for this device.</p>
        </Section>

        <Section
          title="When the app is closed"
          hint="You get a notification instead. In a browser, ringing tasks get one sound and a long vibration; the Android app rings them like an alarm until you act."
        >
          {/Android/i.test(navigator.userAgent) &&
            !document.referrer.startsWith('android-app://') && (
              <a
                href="/downloads/muvance-todo.apk"
                className="mb-3 inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-white"
              >
                <Smartphone className="size-4" /> Get the Android app
              </a>
            )}
          {alerts.state === 'on' ? (
            <p className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
              <Check className="size-4" /> Alerts are on for this device
            </p>
          ) : alerts.state === 'unsupported' ? (
            <p className="text-sm text-muted">
              This browser can't show alerts when closed. On iPhone, add To-do to your Home Screen
              first (Share → Add to Home Screen).
            </p>
          ) : (
            <button
              onClick={() => void alerts.turnOn()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-white"
            >
              <Bell className="size-4" />
              {alerts.state === 'blocked'
                ? 'Alerts are blocked: allow them in the browser'
                : 'Turn on alerts'}
            </button>
          )}
        </Section>

        <Section title="Your role" hint="Decides what To-do shows you.">
          <div className="flex flex-col gap-1.5">
            {jobRoles.map((r) => (
              <button
                key={r}
                onClick={() => {
                  if (r === jobRole) return;
                  void setJobRole(r);
                  toast(`You're set as ${jobRoleLabels[r]}`);
                }}
                className={cn(
                  'flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm ring-1 transition',
                  r === jobRole
                    ? 'bg-ink font-medium text-white ring-ink'
                    : 'ring-line hover:bg-canvas',
                )}
              >
                {jobRoleLabels[r]}
                {r === jobRole && <Check className="size-4" />}
              </button>
            ))}
          </div>
        </Section>
      </div>
    </Sheet>
  );
}
