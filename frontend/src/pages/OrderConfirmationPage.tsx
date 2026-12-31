import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ordersApi } from '../api/orders';
import { OrderStatusBadge } from '../components/ui/Badge';
import { buttonClass } from '../components/ui/Button';
import { OrderItemsTable, ShippingPanel } from '../components/orders/OrderParts';
import { ErrorState, PageLoader } from '../components/ui/States';

export function OrderConfirmationPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ['order', id], queryFn: () => ordersApi.get(id), enabled: Number.isFinite(id) });
  if (q.isPending) return <PageLoader label="Loading your order…" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const order = q.data;
  const confirmed = order.status === 'PAID' || order.status === 'SHIPPED' || order.status === 'DELIVERED';

  return (
    <div className="mx-auto max-w-3xl">
      <div className={`rounded-lg border px-6 py-6 ${confirmed ? 'border-good/30 bg-good-tint' : 'border-line bg-paper-raised'}`}>
        <h1>{confirmed ? 'Thank you, your order is confirmed' : 'This order isn’t confirmed yet'}</h1>
        <p className="mt-2 text-ink-soft">
          Order <span className="font-mono font-medium text-ink">{order.reference}</span> · <OrderStatusBadge status={order.status} />
        </p>
        <p className="mt-1 text-sm text-ink-soft">
          {confirmed ? 'A simulated payment was approved by the server. We’ll update the status here when it ships.'
            : order.canPay ? 'Payment is still needed to confirm this order.' : 'See the order page for details.'}
        </p>
      </div>
      <div className="mt-6 space-y-6">
        <OrderItemsTable order={order} />
        <ShippingPanel order={order} />
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        {order.canPay && <Link to={`/orders/${id}/pay`} className={buttonClass()}>Pay now</Link>}
        <Link to={`/orders/${id}`} className={buttonClass('secondary')}>View order details</Link>
        <Link to="/" className={buttonClass('ghost')}>Continue shopping</Link>
      </div>
    </div>
  );
}
