import type { OrderDetail } from '../../api/types';
import { PaymentStatusBadge } from '../ui/Badge';
import { formatDateTime, formatMoney, statusLabel } from '../../utils/format';

export function OrderItemsTable({ order }: { order: Pick<OrderDetail, 'items' | 'totalAmount'> }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-paper-raised">
      <table className="w-full min-w-[480px] text-sm">
        <caption className="sr-only">Items in this order</caption>
        <thead className="border-b border-line text-left text-ink-faint">
          <tr><th className="px-4 py-2 font-medium">Item</th><th className="px-4 py-2 text-right font-medium">Price</th><th className="px-4 py-2 text-right font-medium">Qty</th><th className="px-4 py-2 text-right font-medium">Total</th></tr>
        </thead>
        <tbody>
          {order.items.map((i) => (
            <tr key={i.productId} className="border-b border-line last:border-0">
              <td className="px-4 py-3"><div className="font-medium">{i.name}</div><div className="text-xs text-ink-faint">{i.sku}</div></td>
              <td className="px-4 py-3 text-right">{formatMoney(i.unitPrice)}</td>
              <td className="px-4 py-3 text-right">{i.quantity}</td>
              <td className="px-4 py-3 text-right">{formatMoney(i.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t border-line-strong"><th colSpan={3} className="px-4 py-3 text-right font-medium">Order total</th><td className="px-4 py-3 text-right text-base font-semibold">{formatMoney(order.totalAmount)}</td></tr></tfoot>
      </table>
    </div>
  );
}

export function PaymentPanel({ payment }: { payment: OrderDetail['payment'] }) {
  return (
    <div className="rounded-lg border border-line bg-paper-raised p-4">
      <h2 className="mb-2 text-base">Payment <span className="ml-1 text-xs font-normal text-ink-faint">(simulated)</span></h2>
      {!payment ? <p className="text-ink-soft">No payment attempt yet.</p> : (
        <dl className="space-y-1 text-sm">
          <div className="flex items-center justify-between"><dt className="text-ink-faint">Status</dt><dd><PaymentStatusBadge status={payment.status} /></dd></div>
          <div className="flex justify-between"><dt className="text-ink-faint">Attempts</dt><dd>{payment.attempts}</dd></div>
          {payment.providerReference && <div className="flex justify-between"><dt className="text-ink-faint">Reference</dt><dd className="font-mono text-xs">{payment.providerReference}</dd></div>}
          {payment.failureReason && <div className="pt-1 text-danger">{payment.failureReason}</div>}
        </dl>
      )}
    </div>
  );
}

export function StatusTimeline({ history }: { history: OrderDetail['history'] }) {
  if (history.length === 0) return null;
  return (
    <div className="rounded-lg border border-line bg-paper-raised p-4">
      <h2 className="mb-3 text-base">Status history</h2>
      <ol className="space-y-3 border-l border-line-strong pl-4">
        {history.map((h, i) => (
          <li key={i} className="relative text-sm">
            <span aria-hidden="true" className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-brand" />
            <div className="font-medium">{statusLabel(h.toStatus)}</div>
            <div className="text-xs text-ink-faint">{formatDateTime(h.changedAt)} · {statusLabel(h.actor)}</div>
            {h.note && <div className="text-ink-soft">{h.note}</div>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ShippingPanel({ order }: { order: Pick<OrderDetail, 'shippingName' | 'shippingAddress'> }) {
  return (
    <div className="rounded-lg border border-line bg-paper-raised p-4">
      <h2 className="mb-2 text-base">Delivery</h2>
      <p className="font-medium">{order.shippingName}</p>
      <p className="whitespace-pre-line text-ink-soft">{order.shippingAddress}</p>
    </div>
  );
}
