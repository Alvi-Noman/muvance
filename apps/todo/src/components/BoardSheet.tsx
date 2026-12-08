import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { todoColors, type TodoColor } from '@muvance/shared';
import { cn } from '@/lib/cn';
import { actions, boardsOf, getState, useStore } from '@/lib/store';
import { setUi, toast, useUi } from '@/lib/ui-state';
import { Button, colorStyles, Sheet } from '@/ui';

/** Add a client, or change one: name, colour and notes (brief, links, logins hints). */
export function BoardSheet() {
  const boardId = useUi((s) => s.boardId);
  const newOwner = useUi((s) => s.newBoardOwner);
  const board = useStore((s) => (boardId && boardId !== 'new' ? s.boards[boardId] : undefined));
  const isNew = boardId === 'new';
  const forName = useStore((s) =>
    newOwner && newOwner !== s.me?.id ? s.people.find((p) => p.id === newOwner)?.name : undefined,
  );
  const open = isNew || Boolean(board && !board.deleted);
  const close = () => setUi({ boardId: null, newBoardOwner: null });

  const [name, setName] = useState('');
  const [color, setColor] = useState<TodoColor>('blue');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (board) {
      setName(board.name);
      setColor(board.color);
      setNote(board.note);
    } else {
      // A colour not used yet.
      const s = getState();
      const used = new Set(boardsOf(s, newOwner ?? s.me?.id ?? null).map((b) => b.color));
      setName('');
      setColor(todoColors.find((c) => !used.has(c)) ?? 'blue');
      setNote('');
    }
  }, [open, board?.id]);

  const save = async () => {
    if (!name.trim()) return;
    if (board) {
      await actions.updateBoard(board.id, { name: name.trim(), color, note });
    } else {
      await actions.addBoard(name, color, note, newOwner ?? undefined);
      toast(`${name.trim()} added`);
    }
    close();
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={
        <h2 className="text-lg font-semibold tracking-tight">
          {isNew ? `Add a client${forName ? ` for ${forName.split(' ')[0]}` : ''}` : 'Client'}
        </h2>
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!name.trim()}>
            {isNew ? 'Add client' : 'Save'}
          </Button>
        </div>
      }
    >
      <form
        className="space-y-6 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="block">
          <span className="text-sm font-medium">Client name</span>
          <input
            autoFocus={isNew}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="e.g. Shoe Lab BD"
            className="mt-1.5 h-11 w-full rounded-xl border border-line bg-white px-3.5 text-[15px] outline-none transition focus:border-ink focus:ring-4 focus:ring-black/5"
          />
        </label>
        <div>
          <span className="text-sm font-medium">Colour</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {todoColors.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setColor(c)}
                className={cn(
                  'flex size-8 items-center justify-center rounded-full text-white ring-offset-2 transition',
                  colorStyles[c].dot,
                  color === c ? 'ring-2 ring-ink' : 'hover:scale-110',
                )}
                aria-label={c}
              >
                {color === c && <Check className="size-4 stroke-[3]" />}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="text-sm font-medium">Notes about this client</span>
          <span className="mt-0.5 block text-[12px] text-muted">
            The brief, budget, links, who to talk to. Kept with the client.
          </span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={6}
            maxLength={4000}
            className="mt-2 w-full resize-y rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm leading-relaxed outline-none transition focus:border-ink focus:ring-4 focus:ring-black/5"
          />
        </label>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
