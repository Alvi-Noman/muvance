import { useState } from 'react';
import type { AccountInfo, SearchEngineId, Settings } from '../../shared/types';
import { SEARCH_ENGINES } from '../../shared/url';
import { page } from '../common/api';
import { Button, Card, PageShell, Row, Toggle } from './kit';
import { usePageData } from './data';

const field =
  'h-9 rounded-full border border-line bg-surface px-3 text-[13px] outline-none focus:shadow-[0_0_0_3px_var(--ring)]';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h2 className="mb-3 px-1 text-[13px] font-semibold tracking-wide text-muted uppercase">
        {title}
      </h2>
      <Card>{children}</Card>
    </div>
  );
}

function ClearData() {
  const [what, setWhat] = useState({
    history: true,
    cookies: false,
    cache: true,
    downloads: false,
  });
  const [status, setStatus] = useState<string | null>(null);
  const options: [keyof typeof what, string, string][] = [
    ['history', 'Browsing history', 'Pages you visited'],
    ['cookies', 'Cookies and site data', 'Signs you out of most sites'],
    ['cache', 'Cached images and files', 'Frees space; some sites load slower next time'],
    ['downloads', 'Download list', 'Files on disk are kept'],
  ];
  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(([key, title, hint]) => (
          <label
            key={key}
            className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3 hover:bg-hover"
          >
            <input
              type="checkbox"
              checked={what[key]}
              onChange={(e) => setWhat((w) => ({ ...w, [key]: e.target.checked }))}
              className="mt-0.5 size-4 accent-[var(--accent)]"
            />
            <span>
              <span className="block text-[13.5px] font-medium">{title}</span>
              <span className="block text-[12.5px] text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button
          variant="primary"
          disabled={!Object.values(what).some(Boolean)}
          onClick={async () => {
            setStatus('Clearing…');
            await page.call('data.clear', what);
            setStatus('Done.');
          }}
        >
          Clear data
        </Button>
        {status && <span className="text-[13px] text-muted">{status}</span>}
      </div>
    </div>
  );
}

function SitePermissions() {
  const [list, reload] = usePageData<{ origin: string; permission: string; value: string }[]>(
    'permissions.list',
    null,
  );
  if (!list) return null;
  if (list.length === 0)
    return <p className="text-[13px] text-muted">No site has asked for special permissions yet.</p>;
  return (
    <ul className="divide-y divide-line">
      {list.map((p) => (
        <li
          key={`${p.origin}|${p.permission}`}
          className="flex items-center gap-3 py-2.5 text-[13px]"
        >
          <span className="min-w-0 flex-1 truncate">{p.origin}</span>
          <span className="text-muted">{p.permission.replace(/^openExternal:/, 'open ')}</span>
          <span className={p.value === 'allow' ? 'text-ok' : 'text-danger'}>
            {p.value === 'allow' ? 'Allowed' : 'Blocked'}
          </span>
          <Button
            variant="ghost"
            className="h-7 px-3"
            onClick={async () => {
              await page.call('permissions.clear', p.origin, p.permission);
              reload();
            }}
          >
            Reset
          </Button>
        </li>
      ))}
    </ul>
  );
}

function AccountSection() {
  const [account] = usePageData<AccountInfo | null>('account.get', 'account');
  if (!account) return null;
  return (
    <Section title="Muvance account">
      <Row
        title={account.name}
        hint={account.email ? `Signed in as ${account.email}` : 'Signed in'}
      >
        <div className="flex gap-2">
          <Button onClick={() => page.call('account.manage')}>Manage account</Button>
          <Button variant="danger" onClick={() => page.call('account.signOut')}>
            Sign out
          </Button>
        </div>
      </Row>
    </Section>
  );
}

export function SettingsPage() {
  const [settings, , setSettings] = usePageData<Settings>('settings.get', 'settings');
  if (!settings) return null;

  const update = async (patch: Partial<Settings>) => {
    setSettings({ ...settings, ...patch });
    setSettings(await page.call<Settings>('settings.update', patch));
  };

  return (
    <PageShell title="Settings" italic="your way.">
      <AccountSection />

      <Section title="Default browser">
        <Row
          title="Make Muvance your default browser"
          hint="Windows opens its Default apps settings, where you pick Muvance Browser."
        >
          <Button variant="primary" onClick={() => page.call('app.setDefaultBrowser')}>
            Make default
          </Button>
        </Row>
      </Section>

      <Section title="Appearance">
        <Row title="Theme">
          <select
            className={field}
            value={settings.theme}
            onChange={(e) => update({ theme: e.target.value as Settings['theme'] })}
          >
            <option value="system">Match Windows</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </Row>
        <Row title="Show home button">
          <Toggle
            label="Show home button"
            checked={settings.showHomeButton}
            onChange={(v) => update({ showHomeButton: v })}
          />
        </Row>
        <Row
          title="Show favorites dock"
          hint="Your favorites as icons at the top of the sidebar · Ctrl+Shift+B"
        >
          <Toggle
            label="Show favorites dock"
            checked={settings.showBookmarksBar}
            onChange={(v) => update({ showBookmarksBar: v })}
          />
        </Row>
        <Row title="Compact sidebar" hint="Show tabs as icons only · Ctrl+\">
          <Toggle
            label="Compact sidebar"
            checked={settings.sidebarCollapsed}
            onChange={(v) => update({ sidebarCollapsed: v })}
          />
        </Row>
      </Section>

      <Section title="Search">
        <Row title="Search engine" hint="Used in the address bar and on the new tab page">
          <select
            className={field}
            value={settings.searchEngine}
            onChange={(e) => update({ searchEngine: e.target.value as SearchEngineId })}
          >
            {Object.entries(SEARCH_ENGINES).map(([id, engine]) => (
              <option key={id} value={id}>
                {engine.name}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </Row>
        {settings.searchEngine === 'custom' && (
          <Row title="Custom search URL" hint="Put %s where the search terms go">
            <input
              className={`${field} w-80`}
              defaultValue={settings.customSearchUrl}
              placeholder="https://example.com/search?q=%s"
              onBlur={(e) => update({ customSearchUrl: e.target.value.trim() })}
            />
          </Row>
        )}
        <Row
          title="Search suggestions"
          hint="Sends what you type in the address bar to your search engine"
        >
          <Toggle
            label="Search suggestions"
            checked={settings.searchSuggestions}
            onChange={(v) => update({ searchSuggestions: v })}
          />
        </Row>
      </Section>

      <Section title="On startup">
        {(
          [
            ['restore', 'Continue where you left off'],
            ['newtab', 'Open the new tab page'],
            ['homepage', 'Open the home page'],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex cursor-pointer items-center gap-3 py-2 text-[14px]">
            <input
              type="radio"
              name="startup"
              checked={settings.startup === value}
              onChange={() => update({ startup: value })}
              className="size-4 accent-[var(--accent)]"
            />
            {label}
          </label>
        ))}
        <div className="mt-3 border-t border-line pt-4">
          <Row title="Home page" hint="Leave empty to use the new tab page">
            <input
              className={`${field} w-80`}
              defaultValue={settings.homepage === 'newtab' ? '' : settings.homepage}
              placeholder="https://muvance.com"
              onBlur={(e) => {
                const v = e.target.value.trim();
                update({ homepage: v ? (/^[a-z]+:/i.test(v) ? v : `https://${v}`) : 'newtab' });
              }}
            />
          </Row>
        </div>
      </Section>

      <Section title="Downloads">
        <Row title="Location" hint={settings.downloadsDir}>
          <Button onClick={() => page.call('settings.chooseDownloadsDir')}>Change</Button>
        </Row>
        <Row title="Ask where to save each file">
          <Toggle
            label="Ask where to save each file"
            checked={settings.askWhereToSave}
            onChange={(v) => update({ askWhereToSave: v })}
          />
        </Row>
      </Section>

      <Section title="Privacy">
        <h3 className="mb-3 text-[14px] font-medium">Clear browsing data</h3>
        <ClearData />
        <h3 className="mt-8 mb-2 text-[14px] font-medium">Site permissions</h3>
        <SitePermissions />
      </Section>

      <Section title="Extensions">
        <Row title="Manage extensions" hint="Install from the Chrome Web Store or load your own">
          <a
            href="muvance://extensions/"
            className="text-[13px] font-medium underline underline-offset-4"
          >
            Open extensions
          </a>
        </Row>
      </Section>
    </PageShell>
  );
}
