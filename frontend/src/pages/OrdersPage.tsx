import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ordersApi } from '../api/orders';
import type { OrderStatus } from '../api/types';
import { useConfig } from '../config/ConfigContext';
import { OrderStatusBadge } from '../components/ui/Badge';
import { buttonClass } from '../components/ui/Button';
import { Pagination } from '../components/ui/Pagination';
import { EmptyState, ErrorState, PageLoader } from '../components/ui/States';
import { formatDateTime, formatMoney, statusLabel } from '../utils/format';

export function OrdersPage() {
  const config = useConfig();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as OrderStatus | null) ?? undefined;
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);
  const q = useQuery({ queryKey: ['orders', { status, page, size: config.ordersPageSize }], queryFn: () => ordersApi.list({ status, page, size: config.ordersPageSize }), placeholderData: keepPreviousData });

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    setParams(next, { replace: true });
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1>My orders</h1>
        <div>
          <label htmlFor="status" className="mb-1 block text-sm font-medium">Status</label>
          <select id="status" value={status ?? ''} onChange={(e) => set({ status: e.target.value || null, page: null })}
            className="rounded-md border border-line-strong bg-paper-raised px-3 py-2 text-sm">
            <option value="">All statuses</option>
            {config.orderStatuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
        </div>
      </div>

      {q.isPending ? <PageLoader label="Loading your orders…" />
        : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        : q.data.content.length === 0 ? (
          <EmptyState title={status ? 'No orders with this status' : 'You haven’t placed any orders yet'}
            message={status ? 'Try another status filter.' : 'When you do, you’ll be able to track them here.'}
            action={<Link to="/" className={buttonClass()}>Start shopping</Link>} />
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-line bg-paper-raised">
              <table className="w-full min-w-[560px] text-sm">
                <caption className="sr-only">Your orders</caption>
                <thead className="border-b border-line text-left text-ink-faint">
                  <tr><th className="px-4 py-2 font-medium">Order</th><th className="px-4 py-2 font-medium">Placed</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 text-right font-medium">Items</th><th className="px-4 py-2 text-right font-medium">Total</th></tr>
                </thead>
                <tbody>
                  {q.data.content.map((o) => (
                    <tr key={o.id} className="border-b border-line last:border-0 hover:bg-paper">
                      <td className="px-4 py-3"><Link to={`/orders/${o.id}`} className="font-mono font-medium text-brand underline">{o.reference}</Link></td>
                      <td className="px-4 py-3 text-ink-soft">{formatDateTime(o.createdAt)}</td>
                      <td className="px-4 py-3"><OrderStatusBadge status={o.status} /></td>
                      <td className="px-4 py-3 text-right">{o.itemCount}</td>
                      <td className="px-4 py-3 text-right font-medium">{formatMoney(o.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={q.data.page} totalPages={q.data.totalPages} totalElements={q.data.totalElements} disabled={q.isFetching}
              onChange={(p) => set({ page: p === 0 ? null : String(p) })} />
          </>
        )}
    </div>
  );
}
