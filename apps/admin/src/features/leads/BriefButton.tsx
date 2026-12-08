import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { toast } from 'sonner';
import type { LeadDetailDto } from '@muvance/shared';
import { Button } from '@/components/ui/Button';
import { useCurrentUser } from '@/features/auth/auth';
import { briefFileName, renderBrief } from '@/features/documents/brief';
import { printHtml } from '@/features/documents/print';

/** Downloads the client brief: the call's answers, numbers and notes as a branded PDF. */
export function BriefButton({ detail }: { detail: LeadDetailDto }) {
  const me = useCurrentUser();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await printHtml(renderBrief(detail, me.name), briefFileName(detail));
    } catch {
      toast.error('Could not prepare the brief');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      variant="secondary"
      onClick={() => void download()}
      loading={busy}
      title='Opens the print window: choose "Save as PDF"'
    >
      <FileDown className="size-4" aria-hidden />
      Brief
    </Button>
  );
}
