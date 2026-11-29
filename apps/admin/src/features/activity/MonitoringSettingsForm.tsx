import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { roleLabels, type MonitoringSettings, type SiteCategory } from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Field';
import { PageLoader } from '@/components/ui/misc';
import { errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import {
  useMonitoredPeople,
  useMonitoringSettings,
  useSaveMonitoringSettings,
} from './activity-api';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function NumberRow({
  label,
  hint,
  value,
  onChange,
  unit = 'min',
  min = 1,
  max = 480,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (n: number) => void;
  unit?: string;
  min?: number;
  max?: number;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium text-neutral-900">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-neutral-500">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-24 text-right"
          aria-label={label}
        />
        <span className="w-8 text-xs text-neutral-500">{unit}</span>
      </div>
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span>
        <span className="block text-sm font-medium text-neutral-900">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-neutral-500">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="size-4 accent-[var(--color-hud)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function Editor({ initial }: { initial: MonitoringSettings }) {
  const [s, setS] = useState(initial);
  const [newSite, setNewSite] = useState('');
  const [newCategory, setNewCategory] = useState<SiteCategory>('not-work');
  const save = useSaveMonitoringSettings();
  const { data: people } = useMonitoredPeople();
  const set = <K extends keyof MonitoringSettings>(key: K, value: MonitoringSettings[K]) =>
    setS((prev) => ({ ...prev, [key]: value }));
  const dirty = JSON.stringify(s) !== JSON.stringify(initial);

  const addSite = () => {
    const domain = newSite
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];
    if (!domain) return;
    set('sites', { ...s.sites, [domain]: newCategory });
    setNewSite('');
  };

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card>
        <CardHeader
          title="Work hours"
          description="Bangladesh time. Nothing is recorded outside these hours."
        />
        <div className="space-y-4 px-5 py-4">
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => {
              const on = s.days.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set('days', on ? s.days.filter((x) => x !== i) : [...s.days, i])}
                  className={cn(
                    'h-9 w-14 rounded-lg text-sm font-medium transition-colors',
                    on
                      ? 'bg-hud text-void'
                      : 'border border-black/10 text-neutral-500 hover:border-black/30',
                  )}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <Input
              type="time"
              value={s.start}
              onChange={(e) => set('start', e.target.value)}
              className="w-36"
              aria-label="Start"
            />
            <span className="text-sm text-neutral-500">to</span>
            <Input
              type="time"
              value={s.end}
              onChange={(e) => set('end', e.target.value)}
              className="w-36"
              aria-label="End"
            />
          </div>
        </div>
        <div className="divide-y divide-black/[0.05] border-t border-black/[0.06] px-5">
          <NumberRow
            label="Idle after"
            hint="No keyboard or mouse for this long (not while a video or call is playing)."
            value={s.idleMinutes}
            onChange={(n) => set('idleMinutes', n)}
            max={60}
          />
          <NumberRow
            label="Break allowance per day"
            hint="People press Take a break in the browser."
            value={s.breakMinutes}
            onChange={(n) => set('breakMinutes', n)}
            min={0}
            max={240}
          />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Alerts"
          description="When to raise an alert. Each one shows in Admin and (if on) is emailed to managers."
        />
        <div className="divide-y divide-black/[0.05] px-5">
          <NumberRow
            label="Not started"
            hint="Minutes after the start time with no work."
            value={s.lateMinutes}
            onChange={(n) => set('lateMinutes', n)}
            min={5}
            max={240}
          />
          <NumberRow
            label="Idle in a row"
            value={s.idleAlertMinutes}
            onChange={(n) => set('idleAlertMinutes', n)}
            min={5}
            max={240}
          />
          <NumberRow
            label="Offline in a row"
            hint="Browser closed or PC off, after they started."
            value={s.offlineAlertMinutes}
            onChange={(n) => set('offlineAlertMinutes', n)}
            min={5}
            max={240}
          />
          <NumberRow
            label="Non-work sites per day"
            value={s.notWorkAlertMinutes}
            onChange={(n) => set('notWorkAlertMinutes', n)}
            min={5}
            max={480}
          />
          <NumberRow
            label="Low activity"
            hint="End-of-day alert below this share of working time."
            value={s.lowActivityPercent}
            onChange={(n) => set('lowActivityPercent', n)}
            unit="%"
            min={10}
            max={100}
          />
          <Toggle
            label="Email alerts as they happen"
            hint="Up to 6 emails per person per day."
            checked={s.emailAlerts}
            onChange={(v) => set('emailAlerts', v)}
          />
          <Toggle
            label="Daily report email"
            hint="Everyone's day, 30 minutes after the end time."
            checked={s.dailyReport}
            onChange={(v) => set('dailyReport', v)}
          />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Sites"
          description="Label sites as work or not work. Sub-domains count too (m.youtube.com = youtube.com). Unlabelled sites are just listed."
        />
        <div className="flex flex-wrap gap-2 border-b border-black/[0.06] px-5 py-4">
          <Input
            value={newSite}
            onChange={(e) => setNewSite(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addSite())}
            placeholder="youtube.com"
            className="min-w-0 flex-1"
            aria-label="Site"
          />
          <Select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as SiteCategory)}
            className="w-36"
            aria-label="Label"
          >
            <option value="not-work">Not work</option>
            <option value="work">Work</option>
          </Select>
          <Button variant="secondary" onClick={addSite}>
            <Plus className="size-4" /> Add
          </Button>
        </div>
        <ul className="max-h-80 divide-y divide-black/[0.05] overflow-y-auto">
          {Object.entries(s.sites)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([domain, category]) => (
              <li key={domain} className="flex items-center gap-3 px-5 py-2.5">
                <span className="min-w-0 flex-1 truncate text-sm">{domain}</span>
                <Select
                  value={category}
                  onChange={(e) =>
                    set('sites', { ...s.sites, [domain]: e.target.value as SiteCategory })
                  }
                  className="h-8 w-32 text-xs"
                  aria-label={`Label for ${domain}`}
                >
                  <option value="not-work">Not work</option>
                  <option value="work">Work</option>
                </Select>
                <Button
                  variant="danger-ghost"
                  size="icon"
                  aria-label={`Remove ${domain}`}
                  onClick={() => {
                    const rest = { ...s.sites };
                    delete rest[domain];
                    set('sites', rest);
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="Who is monitored"
          description="Everyone using Muvance Browser except the owner, unless you switch them off here."
        />
        <ul className="max-h-96 divide-y divide-black/[0.05] overflow-y-auto">
          {people?.map((p) => {
            const owner = p.role === 'owner';
            const excluded = s.excludedUserIds.includes(p.id);
            return (
              <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-neutral-900">
                    {p.name}
                  </span>
                  <span className="text-xs text-neutral-500">{roleLabels[p.role]}</span>
                </span>
                {owner ? (
                  <span className="text-xs text-neutral-500">Never monitored</span>
                ) : (
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--color-hud)]"
                    checked={!excluded}
                    aria-label={`Monitor ${p.name}`}
                    onChange={(e) =>
                      set(
                        'excludedUserIds',
                        e.target.checked
                          ? s.excludedUserIds.filter((id) => id !== p.id)
                          : [...s.excludedUserIds, p.id],
                      )
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="sticky bottom-4 flex items-center justify-end gap-3 xl:col-span-2">
        {save.isError && <p className="text-sm text-red-600">{errorMessage(save.error)}</p>}
        {save.isSuccess && !dirty && <p className="text-sm text-emerald-500">Saved</p>}
        <Button variant="ghost" disabled={!dirty} onClick={() => setS(initial)}>
          Undo changes
        </Button>
        <Button disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(s)}>
          Save settings
        </Button>
      </div>
    </div>
  );
}

export function MonitoringSettingsForm() {
  const { data } = useMonitoringSettings();
  if (!data) return <PageLoader />;
  // Re-mount after saving so the form starts from what the server stored.
  return <Editor key={JSON.stringify(data)} initial={data} />;
}
