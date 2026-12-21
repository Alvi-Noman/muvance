import { paymentStatusLabels, type PaymentDto, type PaymentStatus } from '@muvance/shared';
import { Badge } from '@/components/ui/misc';

const styles: Record<PaymentStatus, string> = {
  requested: 'bg-neutral-100 text-neutral-700',
  submitted: 'bg-amber-50 text-amber-700',
  paid: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
  cancelled: 'bg-neutral-100 text-neutral-500',
};

export function PaymentStatusBadge({
  payment,
}: {
  payment: Pick<PaymentDto, 'status' | 'direction'>;
}) {
  if (payment.direction === 'out') {
    return <Badge className="bg-violet-50 text-violet-700">Money out</Badge>;
  }
  return <Badge className={styles[payment.status]}>{paymentStatusLabels[payment.status]}</Badge>;
}
