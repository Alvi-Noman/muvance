import { Plus } from 'lucide-react';
import { boardsOf, useStore } from '@/lib/store';
import { setUi } from '@/lib/ui-state';
import { Avatar, Button } from '@/ui';
import { BoardCard, EmptySlot } from './BoardCard';

const SLOTS = 10;

export const addClientFor = (ownerId: string) => setUi({ boardId: 'new', newBoardOwner: ownerId });

/** One marketer's clients: 5 + 5 on a computer, one after another on a phone. */
export function ClientsGrid({ ownerId }: { ownerId: string }) {
  const boards = useStore((s) => boardsOf(s, ownerId));
  const me = useStore((s) => s.me);
  const person = useStore((s) => s.people.find((p) => p.id === ownerId));
  const empty = Math.max(0, SLOTS - boards.length);

  return (
    <>
      {ownerId !== me?.id && person && (
        <p className="mb-3 text-sm text-muted">
          You're looking at <span className="font-medium text-ink">{person.name}</span>'s clients.
          Their alerts go to them.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {boards.map((b, i) => (
          <BoardCard key={b.id} board={b} index={i} count={boards.length} />
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <EmptySlot
            key={`slot-${i}`}
            first={i === 0}
            index={boards.length + i}
            ownerId={ownerId}
          />
        ))}
      </div>
      {boards.length >= SLOTS && (
        <div className="mt-4 flex justify-center">
          <Button variant="soft" onClick={() => addClientFor(ownerId)}>
            Add another client
          </Button>
        </div>
      )}
    </>
  );
}

/** Every marketer's clients, one section per person (managers' default view). */
export function TeamClients() {
  const people = useStore((s) => s.people);
  const boards = useStore((s) => s.boards);
  const sections = people
    .map((p) => ({
      person: p,
      boards: Object.values(boards)
        .filter((b) => b.ownerId === p.id && !b.deleted && !b.id.startsWith('personal-'))
        .sort((a, b) => a.position - b.position),
    }))
    .filter((x) => x.boards.length > 0 || x.person.jobRole === 'digital_marketer');

  if (!sections.length) {
    return (
      <p className="py-16 text-center text-sm text-muted">
        No clients yet. Once your marketers add their clients, they all show up here.
      </p>
    );
  }

  return (
    <div className="space-y-7">
      {sections.map(({ person, boards: list }) => (
        <section key={person.id}>
          <header className="mb-2.5 flex items-center gap-2.5">
            <Avatar name={person.name} url={person.avatarUrl} className="size-7 text-[10px]" />
            <h2 className="text-[15px] font-semibold tracking-tight">{person.name}</h2>
            <span className="text-[12.5px] text-muted">
              {list.length} client{list.length === 1 ? '' : 's'}
            </span>
            <button
              onClick={() => addClientFor(person.id)}
              className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-medium text-muted hover:bg-white hover:text-ink"
            >
              <Plus className="size-3.5" /> Add client
            </button>
          </header>
          {list.length ? (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {list.map((b, i) => (
                <BoardCard key={b.id} board={b} index={i} count={list.length} />
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border-[1.5px] border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
              No clients yet
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
