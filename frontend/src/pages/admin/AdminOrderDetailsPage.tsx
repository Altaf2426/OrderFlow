import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { adminApi } from '../../api/admin';
import { normalizeError } from '../../api/errors';
import type { OrderStatus } from '../../api/types';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ErrorState, PageLoader } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { OrderItemsTable, PaymentPanel, ShippingPanel, StatusTimeline } from '../../components/orders/OrderParts';
import { formatDateTime } from '../../utils/format';

// Which "next step" button to offer. The backend re-validates every change; if this ever disagrees it answers 409.
const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  PAID: { to: 'SHIPPED', label: 'Mark as shipped' },
  SHIPPED: { to: 'DELIVERED', label: 'Mark as delivered' },
};

export function AdminOrderDetailsPage() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const toast = useToast();
  const [cancelling, setCancelling] = useState(false);
  const [note, setNote] = useState('');
  const key = ['admin', 'order', id];
  const q = useQuery({ queryKey: key, queryFn: () => adminApi.order(id), enabled: Number.isFinite(id) });

  const change = useMutation({
    mutationFn: (v: { to: OrderStatus; note?: string }) => adminApi.changeOrderStatus(id, v.to, q.data!.status, v.note),
    onSuccess: (order) => {
      qc.setQueryData(key, order);
      void qc.invalidateQueries({ queryKey: ['admin', 'orders'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'stats'] });
      toast.success(`Order is now ${order.status.toLowerCase().replace('_', ' ')}`);
      setCancelling(false); setNote('');
    },
    onError: (e) => {
      const err = normalizeError(e);
      toast.error(err.code === 'STALE_ORDER_STATE' || err.code === 'INVALID_ORDER_STATE'
        ? 'This order was changed by someone else or can’t move to that status. The latest state is shown.' : err.message);
      setCancelling(false);
      void qc.invalidateQueries({ queryKey: key });
    },
  });

  if (q.isPending) return <PageLoader label="Loading order…" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const o = q.data;
  const next = NEXT[o.status];

  return (
    <div>
      <Link to="/admin/orders" className="text-sm text-brand underline">← Orders</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-mono">{o.reference}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-ink-soft">{o.customerName} · {o.customerEmail} · {formatDateTime(o.createdAt)} <OrderStatusBadge status={o.status} /></p>
        </div>
        <div className="flex gap-3">
          {next && <Button onClick={() => change.mutate({ to: next.to })} loading={change.isPending && !cancelling}>{next.label}</Button>}
          {o.canCancel && <Button variant="danger" onClick={() => setCancelling(true)}>Cancel order</Button>}
        </div>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6"><OrderItemsTable order={o} /><StatusTimeline history={o.history} /></div>
        <div className="space-y-6"><PaymentPanel payment={o.payment} /><ShippingPanel order={o} /></div>
      </div>

      <Modal open={cancelling} title={`Cancel ${o.reference}?`} onClose={() => setCancelling(false)} busy={change.isPending}>
        <p className="text-ink-soft">{o.status === 'PAID' ? 'The payment is refunded (simulated) and items return to stock.' : 'Reserved stock is released.'} This can’t be undone.</p>
        <label htmlFor="cancel-note" className="mb-1 mt-4 block text-sm font-medium">Note (optional)</label>
        <input id="cancel-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} className="block w-full rounded-md border border-line-strong px-3 py-2" />
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setCancelling(false)} disabled={change.isPending}>Keep order</Button>
          <Button variant="danger" loading={change.isPending} onClick={() => change.mutate({ to: 'CANCELLED', note })}>Cancel order</Button>
        </div>
      </Modal>
    </div>
  );
}
