import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/admin';
import type { OrderStatus } from '../../api/types';
import { useConfig } from '../../config/ConfigContext';
import { OrderStatusBadge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { formatDateTime, formatMoney, statusLabel } from '../../utils/format';

const ctl = 'rounded-md border border-line-strong bg-paper-raised px-3 py-2 text-sm';

export function AdminOrdersPage() {
  const config = useConfig();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as OrderStatus | null) ?? undefined;
  const q = params.get('q') ?? '';
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);
  const [search, setSearch] = useState(q);
  const debounced = useDebouncedValue(search);
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => { if (debounced.trim() !== q) set({ q: debounced.trim() || null }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [debounced]);

  const list = useQuery({
    queryKey: ['admin', 'orders', { status, q, page, size: config.adminPageSize }],
    queryFn: () => adminApi.orders({ status, q, page, size: config.adminPageSize }),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <h1 className="mb-6">Orders</h1>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mb-5 flex flex-wrap items-end gap-3">
        <div><label htmlFor="ao-q" className="mb-1 block text-sm font-medium">Search</label>
          <input id="ao-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Reference or customer email" className={`${ctl} w-64`} /></div>
        <div><label htmlFor="ao-status" className="mb-1 block text-sm font-medium">Status</label>
          <select id="ao-status" value={status ?? ''} onChange={(e) => set({ status: e.target.value || null })} className={ctl}>
            <option value="">All statuses</option>{config.orderStatuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></div>
      </form>
      {list.isPending ? <PageLoader label="Loading orders…" />
        : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        : list.data.content.length === 0 ? <EmptyState title="No orders found" message="Change the filters to see more." />
        : (
          <>
            <div className="overflow-x-auto rounded-lg border border-line bg-paper-raised">
              <table className="w-full min-w-[680px] text-sm">
                <caption className="sr-only">All orders</caption>
                <thead className="border-b border-line text-left text-ink-faint"><tr><th className="px-4 py-2 font-medium">Order</th><th className="px-4 py-2 font-medium">Customer</th><th className="px-4 py-2 font-medium">Placed</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 text-right font-medium">Total</th></tr></thead>
                <tbody>
                  {list.data.content.map((o) => (
                    <tr key={o.id} className="border-b border-line last:border-0 hover:bg-paper">
                      <td className="px-4 py-3"><Link to={`/admin/orders/${o.id}`} className="font-mono font-medium text-brand underline">{o.reference}</Link></td>
                      <td className="px-4 py-3"><div>{o.customerName}</div><div className="text-xs text-ink-faint">{o.customerEmail}</div></td>
                      <td className="px-4 py-3 text-ink-soft">{formatDateTime(o.createdAt)}</td>
                      <td className="px-4 py-3"><OrderStatusBadge status={o.status} /></td>
                      <td className="px-4 py-3 text-right font-medium">{formatMoney(o.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={list.data.page} totalPages={list.data.totalPages} totalElements={list.data.totalElements} disabled={list.isFetching}
              onChange={(p) => set({ page: p === 0 ? null : String(p) })} />
          </>
        )}
    </div>
  );
}
