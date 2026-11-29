'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { loadDemoAction } from '@/app/actions';
import { Button, useToast } from './ui';

export function DemoButton() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const r = await loadDemoAction();
        setBusy(false);
        if (!r.ok) return toast(r.error, 'error');
        const id = (r.data as { productId: string }).productId;
        router.push(`/products/${id}`);
      }}
    >
      Load demo product
    </Button>
  );
}
