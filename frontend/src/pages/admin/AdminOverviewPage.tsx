import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminApi } from '../../api/admin';
import type { OrderStatus } from '../../api/types';
import { useConfig } from '../../config/ConfigContext';
import { ErrorState, PageLoader } from '../../components/ui/States';
import { formatMoney, statusLabel } from '../../utils/format';

function Stat({ label, value, to, hint }: { label: string; value: string | number; to?: string; hint?: string }) {
  const body = (
    <>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
      {hint && <p className="mt-1 text-xs text-ink-faint">{hint}</p>}
    </>
  );
  const cls = 'rounded-lg border border-line bg-paper-raised p-4';
  return to ? <Link to={to} className={`${cls} block hover:border-brand`}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function AdminOverviewPage() {
  const config = useConfig();
  const q = useQuery({ queryKey: ['admin', 'stats'], queryFn: adminApi.stats });
  if (q.isPending) return <PageLoader label="Loading overview…" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const s = q.data;
  const awaiting = s.ordersByStatus.PENDING_PAYMENT + s.ordersByStatus.PAYMENT_FAILED;

  return (
    <div>
      <h1>Overview</h1>
      <dl className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Stat label="Revenue" value={formatMoney(s.revenue)} hint="Paid, shipped and delivered orders" />
        <Stat label="Orders" value={s.totalOrders} to="/admin/orders" />
        <Stat label="Awaiting payment" value={awaiting} to="/admin/orders?status=PENDING_PAYMENT" hint="Stock is held for these orders" />
        <Stat label="Active products" value={s.activeProducts} to="/admin/products?status=ACTIVE" />
        <Stat label="Low stock" value={s.lowStockProducts} to="/admin/products?lowStock=true" hint={`${s.lowStockThreshold} or fewer available`} />
      </dl>
      <h2 className="mb-3 mt-10">Orders by status</h2>
      <ul className="divide-y divide-line rounded-lg border border-line bg-paper-raised text-sm">
        {(config.orderStatuses as OrderStatus[]).map((st) => (
          <li key={st}>
            <Link to={`/admin/orders?status=${st}`} className="flex justify-between px-4 py-2.5 hover:bg-paper">
              <span>{statusLabel(st)}</span><span className="font-medium">{s.ordersByStatus[st]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
