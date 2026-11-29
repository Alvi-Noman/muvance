'use client';

import { Plus, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  archiveClientAction,
  createClientAction,
  createProductAction,
  updateClientAction,
} from '@/app/actions';
import { Button, Dialog, Input, Label, Select, Textarea, useToast } from './ui';

export function ClientSearch({ initial }: { initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  useEffect(() => {
    const t = setTimeout(() => {
      if (q !== initial) router.replace(q ? `/clients?q=${encodeURIComponent(q)}` : '/clients');
    }, 250);
    return () => clearTimeout(t);
  }, [q, initial, router]);
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
      <Input
        className="pl-9"
        placeholder="Search clients"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
    </div>
  );
}

export function NewClientButton({ autoOpen }: { autoOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(autoOpen));
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> New client
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New client">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const r = await createClientAction(name, notes);
            setBusy(false);
            if (!r.ok) return setError(r.error);
            router.push(`/clients/${r.data}`);
          }}
        >
          <div>
            <Label>Client name</Label>
            <Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>Notes: brand voice, do’s and don’ts</Label>
            <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Create client
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function ClientNotes({
  id,
  name: initialName,
  notes: initialNotes,
}: {
  id: string;
  name: string;
  notes: string;
}) {
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [notes, setNotes] = useState(initialNotes);
  const dirty = name !== initialName || notes !== initialNotes;
  return (
    <div className="space-y-3">
      <div>
        <Label>Client name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <Label>Notes: brand voice, do’s and don’ts (goes into every prompt)</Label>
        <Textarea rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="flex justify-between">
        <Button
          variant="ghost"
          size="sm"
          className="text-red-600"
          onClick={async () => {
            if (
              !confirm(
                'Archive this client? Their products disappear from Today and the client list.',
              )
            )
              return;
            const r = await archiveClientAction(id);
            if (!r.ok) return toast(r.error, 'error');
            router.push('/clients');
          }}
        >
          Archive client
        </Button>
        <Button
          size="sm"
          disabled={!dirty}
          onClick={async () => {
            const r = await updateClientAction(id, { name, notes });
            if (!r.ok) return toast(r.error, 'error');
            toast('Saved');
            router.refresh();
          }}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

export function NewProductButton({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [businessType, setType] = useState('problem_solving');
  const [competitionLevel, setComp] = useState('has_competition');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Add product
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add product">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const r = await createProductAction(clientId, { name, businessType, competitionLevel });
            setBusy(false);
            if (!r.ok) return setError(r.error);
            router.push(`/products/${r.data}?tab=brief`);
          }}
        >
          <div>
            <Label>Product name (as it’s said in the ad)</Label>
            <Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
            <p className="mt-1 text-xs text-slate-500">
              Every base starts “এটা হচ্ছে {name || '…'}”.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Business type</Label>
              <Select value={businessType} onChange={(e) => setType(e.target.value)}>
                <option value="problem_solving">Problem solving</option>
                <option value="lifestyle">Lifestyle</option>
              </Select>
            </div>
            <div>
              <Label>Competition</Label>
              <Select value={competitionLevel} onChange={(e) => setComp(e.target.value)}>
                <option value="has_competition">Has competition</option>
                <option value="no_competition">No competition</option>
              </Select>
            </div>
          </div>
          {businessType === 'lifestyle' ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Lifestyle products (clothing etc.) should test visuals, not hooks. The hook-testing
              flow is built for problem-solving products.
            </p>
          ) : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Create and fill the brief
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
