import { ArrowDown, ArrowUp, Pencil, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Bookmark } from '../../shared/types';
import { page } from '../common/api';
import { Button, Card, Empty, Favicon, PageShell } from './kit';
import { usePageData } from './data';

const field =
  'h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-3 text-[13px] outline-none focus:shadow-[0_0_0_3px_var(--ring)]';

function EditRow({ bookmark, onDone }: { bookmark: Bookmark; onDone: () => void }) {
  const [title, setTitle] = useState(bookmark.title);
  const [url, setUrl] = useState(bookmark.url);
  return (
    <form
      className="flex flex-wrap items-center gap-2 px-3 py-2"
      onSubmit={async (e) => {
        e.preventDefault();
        await page.call('bookmarks.update', bookmark.id, {
          title: title.trim() || url,
          url: url.trim(),
        });
        onDone();
      }}
    >
      <input
        className={field}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="Name"
        autoFocus
      />
      <input
        className={field}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        aria-label="URL"
      />
      <Button type="submit" variant="primary">
        Save
      </Button>
      <Button variant="ghost" onClick={onDone}>
        Cancel
      </Button>
    </form>
  );
}

export function BookmarksPage() {
  const [bookmarks] = usePageData<Bookmark[]>('bookmarks.list', 'bookmarks');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const visible = (bookmarks ?? []).filter(
    (b) => !q || b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q),
  );

  return (
    <PageShell title="Bookmarks" italic="worth keeping.">
      <label className="mb-6 flex h-11 items-center gap-3 rounded-full border border-line bg-surface px-4 focus-within:shadow-[0_0_0_3px_var(--ring)]">
        <Search className="size-4 text-muted" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search bookmarks"
          aria-label="Search bookmarks"
          className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
        />
      </label>

      {bookmarks && visible.length === 0 && (
        <Empty>
          {q
            ? 'No bookmarks match.'
            : 'Press Ctrl+D on any page, or click the star in the address bar.'}
        </Empty>
      )}

      {visible.length > 0 && (
        <Card className="p-3">
          <ul>
            {visible.map((b) =>
              editing === b.id ? (
                <li key={b.id}>
                  <EditRow bookmark={b} onDone={() => setEditing(null)} />
                </li>
              ) : (
                <li
                  key={b.id}
                  className="group flex items-center gap-3 rounded-2xl px-3 py-2 hover:bg-hover"
                >
                  <Favicon url={b.url} />
                  <a href={b.url} className="min-w-0 flex-1 truncate text-[13.5px]" title={b.url}>
                    {b.title}
                    <span className="ml-2 text-muted">{b.url}</span>
                  </a>
                  <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                    {!q && (
                      <>
                        <IconButton
                          label="Move up"
                          onClick={() =>
                            page.call('bookmarks.move', b.id, bookmarks!.indexOf(b) - 1)
                          }
                        >
                          <ArrowUp className="size-3.5" />
                        </IconButton>
                        <IconButton
                          label="Move down"
                          onClick={() =>
                            page.call('bookmarks.move', b.id, bookmarks!.indexOf(b) + 1)
                          }
                        >
                          <ArrowDown className="size-3.5" />
                        </IconButton>
                      </>
                    )}
                    <IconButton label="Edit" onClick={() => setEditing(b.id)}>
                      <Pencil className="size-3.5" />
                    </IconButton>
                    <IconButton label="Delete" onClick={() => page.call('bookmarks.remove', b.id)}>
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                </li>
              ),
            )}
          </ul>
        </Card>
      )}
    </PageShell>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-7 place-items-center rounded-full text-muted hover:bg-press hover:text-fg"
    >
      {children}
    </button>
  );
}
