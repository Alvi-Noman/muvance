import { File, FolderOpen, Pause, Play, X } from 'lucide-react';
import type { DownloadInfo } from '../../shared/types';
import { hostOf } from '../../shared/url';
import { page } from '../common/api';
import { Button, Card, Empty, PageShell } from './kit';
import { formatBytes, usePageData } from './data';

function statusText(d: DownloadInfo): string {
  switch (d.status) {
    case 'progressing':
      return d.totalBytes
        ? `${formatBytes(d.receivedBytes)} of ${formatBytes(d.totalBytes)}`
        : `${formatBytes(d.receivedBytes)} downloaded`;
    case 'paused':
      return `Paused · ${formatBytes(d.receivedBytes)}${d.totalBytes ? ` of ${formatBytes(d.totalBytes)}` : ''}`;
    case 'completed':
      return formatBytes(d.totalBytes || d.receivedBytes);
    case 'cancelled':
      return 'Cancelled';
    case 'interrupted':
      return 'Failed';
  }
}

export function DownloadsPage() {
  const [downloads] = usePageData<DownloadInfo[]>('downloads.list', 'downloads');
  const act = (id: string, action: string) => page.call('downloads.action', id, action);

  return (
    <PageShell
      title="Downloads"
      italic="all in one place."
      actions={
        downloads && downloads.length > 0 ? (
          <Button variant="ghost" onClick={() => act('', 'clear')}>
            Clear list
          </Button>
        ) : null
      }
    >
      {downloads && downloads.length === 0 && <Empty>Files you download will appear here.</Empty>}
      <div className="space-y-3">
        {downloads?.map((d) => {
          const active = d.status === 'progressing' || d.status === 'paused';
          const done = d.status === 'completed';
          const pct = d.totalBytes ? Math.min(100, (d.receivedBytes / d.totalBytes) * 100) : 0;
          return (
            <Card key={d.id} className="flex items-center gap-4 p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-field">
                <File className="size-5 text-muted" />
              </span>
              <div className="min-w-0 flex-1">
                {done ? (
                  <button
                    type="button"
                    className="block max-w-full truncate text-left text-[14px] font-medium hover:underline"
                    onClick={() => act(d.id, 'open')}
                  >
                    {d.filename}
                  </button>
                ) : (
                  <div
                    className={`truncate text-[14px] font-medium ${active ? '' : 'text-muted line-through'}`}
                  >
                    {d.filename}
                  </div>
                )}
                <div className="mt-0.5 truncate text-[12.5px] text-muted">
                  {statusText(d)} · {hostOf(d.url)}
                </div>
                {active && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-field">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r from-[var(--space)] to-[var(--space-2)] shadow-[0_0_10px_var(--space)] transition-[width] ${d.totalBytes ? '' : 'w-1/3 animate-pulse'}`}
                      style={d.totalBytes ? { width: `${pct}%` } : undefined}
                    />
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {d.status === 'progressing' && (
                  <Button
                    variant="ghost"
                    className="w-9 px-0"
                    aria-label="Pause"
                    onClick={() => act(d.id, 'pause')}
                  >
                    <Pause className="size-4" />
                  </Button>
                )}
                {d.status === 'paused' && (
                  <Button
                    variant="ghost"
                    className="w-9 px-0"
                    aria-label="Resume"
                    onClick={() => act(d.id, 'resume')}
                  >
                    <Play className="size-4" />
                  </Button>
                )}
                {active && (
                  <Button variant="ghost" onClick={() => act(d.id, 'cancel')}>
                    Cancel
                  </Button>
                )}
                {done && (
                  <Button variant="ghost" onClick={() => act(d.id, 'show')}>
                    <FolderOpen className="size-4" /> Show in folder
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="w-9 px-0"
                  aria-label="Remove from list"
                  onClick={() => act(d.id, 'remove')}
                >
                  <X className="size-4" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </PageShell>
  );
}
