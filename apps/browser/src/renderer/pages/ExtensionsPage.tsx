import { FolderOpen, Puzzle, RefreshCw, Store } from 'lucide-react';
import { useState } from 'react';
import type { ExtensionInfo } from '../../shared/types';
import { page } from '../common/api';
import { Button, Card, Empty, PageShell, Toggle } from './kit';
import { usePageData } from './data';

export function ExtensionsPage() {
  const [extensions, reload, setExtensions] = usePageData<ExtensionInfo[]>(
    'extensions.list',
    'extensions',
  );
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showIds, setShowIds] = useState(false);

  return (
    <PageShell
      title="Extensions"
      italic="make it yours."
      actions={
        <>
          <Button variant="primary" onClick={() => page.call('extensions.openStore')}>
            <Store className="size-4" /> Chrome Web Store
          </Button>
          <Button
            onClick={async () => {
              setMessage(null);
              const error = await page.call<string | null>('extensions.loadUnpacked');
              if (error) setMessage(error);
            }}
          >
            <FolderOpen className="size-4" /> Load unpacked
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMessage(null);
              try {
                setExtensions(await page.call<ExtensionInfo[]>('extensions.update'));
                setMessage('Extensions are up to date.');
              } catch {
                setMessage('Could not check for updates. Are you online?');
              } finally {
                setBusy(false);
              }
            }}
          >
            <RefreshCw className={`size-4 ${busy ? 'animate-spin' : ''}`} /> Update
          </Button>
        </>
      }
    >
      <p className="mb-6 max-w-2xl text-[14px] text-muted">
        Muvance Browser runs Chrome extensions. Open the Chrome Web Store and click{' '}
        <strong className="font-medium text-fg">Add to Muvance Browser</strong> on any extension, or
        load your own from a folder with{' '}
        <strong className="font-medium text-fg">Load unpacked</strong>.
      </p>

      {message && (
        <div
          role="status"
          className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-[13.5px]"
        >
          {message}
        </div>
      )}

      {extensions && extensions.length === 0 && (
        <Empty>
          <Puzzle className="mx-auto mb-3 size-8" />
          No extensions yet. Try uBlock Origin Lite, Dark Reader or a password manager from the
          Chrome Web Store.
        </Empty>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {extensions?.map((ext) => (
          <Card key={ext.id} className="flex flex-col gap-4 p-5">
            <div className="flex gap-4">
              {ext.icon ? (
                <img src={ext.icon} alt="" className="size-12 shrink-0 rounded-xl" />
              ) : (
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-field">
                  <Puzzle className="size-6 text-muted" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <h2 className="truncate text-[15px] font-semibold">{ext.name}</h2>
                  <span className="shrink-0 text-[12px] text-faint">{ext.version}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[13px] text-muted">{ext.description}</p>
                {ext.unpacked && (
                  <span className="mt-2 inline-block rounded-full bg-field px-2 py-0.5 text-[11px] text-muted">
                    Unpacked
                  </span>
                )}
                {showIds && (
                  <p className="mt-2 font-mono text-[11px] break-all text-faint">{ext.id}</p>
                )}
              </div>
            </div>
            <div className="mt-auto flex items-center gap-1">
              {ext.optionsUrl && ext.enabled && (
                <Button
                  variant="ghost"
                  className="px-3"
                  onClick={() => page.call('extensions.openOptions', ext.optionsUrl)}
                >
                  Options
                </Button>
              )}
              <Button
                variant="danger"
                className="px-3"
                onClick={async () => {
                  await page.call('extensions.remove', ext.id);
                  reload();
                }}
              >
                Remove
              </Button>
              <div className="ml-auto">
                <Toggle
                  label={ext.enabled ? `Turn off ${ext.name}` : `Turn on ${ext.name}`}
                  checked={ext.enabled}
                  onChange={async (on) => {
                    setExtensions(
                      extensions.map((x) => (x.id === ext.id ? { ...x, enabled: on } : x)),
                    );
                    try {
                      await page.call('extensions.setEnabled', ext.id, on);
                    } catch (err) {
                      setMessage(`Could not change ${ext.name}: ${String(err)}`);
                    }
                    reload();
                  }}
                />
              </div>
            </div>
          </Card>
        ))}
      </div>

      {extensions && extensions.length > 0 && (
        <label className="mt-8 flex items-center gap-2 text-[13px] text-muted">
          <input
            type="checkbox"
            checked={showIds}
            onChange={(e) => setShowIds(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          Show extension IDs
        </label>
      )}
    </PageShell>
  );
}
