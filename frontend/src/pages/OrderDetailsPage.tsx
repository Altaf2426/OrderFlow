import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { normalizeError } from '../api/errors';
import { ordersApi } from '../api/orders';
import { OrderStatusBadge } from '../components/ui/Badge';
import { Button, buttonClass } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/Modal';
import { ErrorState, PageLoader } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { OrderItemsTable, PaymentPanel, ShippingPanel, StatusTimeline } from '../components/orders/OrderParts';
import { formatDateTime } from '../utils/format';

export function OrderDetailsPage() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const q = useQuery({ queryKey: ['order', id], queryFn: () => ordersApi.get(id), enabled: Number.isFinite(id) });

  const cancel = useMutation({
    mutationFn: () => ordersApi.cancel(id),
    onSuccess: (order) => {
      qc.setQueryData(['order', id], order);
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast.success(`Order ${order.reference} cancelled`);
      setConfirming(false);
    },
    onError: (e) => {
      const err = normalizeError(e);
      toast.error(err.code === 'INVALID_ORDER_STATE'
        ? 'This order changed in the meantime, so it can’t be cancelled any more. We’ve refreshed it.' : err.message);
      setConfirming(false);
      void qc.invalidateQueries({ queryKey: ['order', id] });      // show the real, current state
    },
  });

  if (q.isPending) return <PageLoader label="Loading order…" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const o = q.data;

  return (
    <div>
      <Link to="/orders" className="text-sm text-brand underline">← All orders</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-mono">{o.reference}</h1>
          <p className="mt-1 flex items-center gap-2 text-ink-soft">Placed {formatDateTime(o.createdAt)} <OrderStatusBadge status={o.status} /></p>
        </div>
        <div className="flex gap-3">
          {o.canPay && <Link to={`/orders/${o.id}/pay`} className={buttonClass()}>{o.status === 'PAYMENT_FAILED' ? 'Retry payment' : 'Pay now'}</Link>}
          {o.canCancel && <Button variant="danger" onClick={() => setConfirming(true)}>Cancel order</Button>}
        </div>
      </div>

      {o.reservationExpiresAt && o.canPay && (
        <p role="note" className="mt-4 rounded-md bg-warn-tint px-3 py-2 text-sm text-warn">
          Your items are reserved until {formatDateTime(o.reservationExpiresAt)}. Unpaid orders are cancelled after that.
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6"><OrderItemsTable order={o} /><StatusTimeline history={o.history} /></div>
        <div className="space-y-6"><PaymentPanel payment={o.payment} /><ShippingPanel order={o} /></div>
      </div>

      <ConfirmDialog open={confirming} title={`Cancel order ${o.reference}?`} destructive confirmLabel="Cancel order" cancelLabel="Keep order"
        busy={cancel.isPending} onCancel={() => setConfirming(false)} onConfirm={() => cancel.mutate()}
        message={o.status === 'PAID'
          ? 'Your payment will be refunded (simulated) and the items returned to stock. This can’t be undone.'
          : 'The reserved items will be released. This can’t be undone.'} />
    </div>
  );
}
