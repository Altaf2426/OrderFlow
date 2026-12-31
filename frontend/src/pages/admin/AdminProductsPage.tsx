import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/admin';
import { normalizeError } from '../../api/errors';
import type { AdminProduct } from '../../api/types';
import { AvailabilityBadge, Badge } from '../../components/ui/Badge';
import { Button, buttonClass } from '../../components/ui/Button';
import { TextField } from '../../components/ui/Field';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineError, PageLoader } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { useConfig } from '../../config/ConfigContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { formatDateTime, formatMoney, statusLabel } from '../../utils/format';
import { stockAdjustmentSchema, type StockAdjustmentForm } from '../../utils/schemas';

type Dialog = { kind: 'adjust' | 'history' | 'toggle'; product: AdminProduct } | null;
const ctl = 'rounded-md border border-line-strong bg-paper-raised px-3 py-2 text-sm';

export function AdminProductsPage() {
  const config = useConfig();
  const defaultSort = config.adminProductSorts[0]?.value ?? '';
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = (params.get('status') as 'ALL' | 'ACTIVE' | 'INACTIVE' | null) ?? 'ALL';
  const lowStock = params.get('lowStock') === 'true';
  const sort = params.get('sort') ?? defaultSort;
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);
  const [search, setSearch] = useState(q);
  const debounced = useDebouncedValue(search);
  const [dialog, setDialog] = useState<Dialog>(null);

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => { if (debounced.trim() !== q) set({ q: debounced.trim() || null }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [debounced]);

  const list = useQuery({
    queryKey: ['admin', 'products', { q, status, lowStock, sort, page, size: config.adminPageSize }],
    queryFn: () => adminApi.products({ q, status, lowStock, sort, page, size: config.adminPageSize }),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1>Products &amp; stock</h1>
        <Link to="/admin/products/new" className={buttonClass()}>New product</Link>
      </div>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mb-5 flex flex-wrap items-end gap-3">
        <div><label htmlFor="ap-q" className="mb-1 block text-sm font-medium">Search</label>
          <input id="ap-q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or SKU" className={ctl} /></div>
        <div><label htmlFor="ap-status" className="mb-1 block text-sm font-medium">Status</label>
          <select id="ap-status" value={status} onChange={(e) => set({ status: e.target.value === 'ALL' ? null : e.target.value })} className={ctl}>
            <option value="ALL">All</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></div>
        <div><label htmlFor="ap-sort" className="mb-1 block text-sm font-medium">Sort by</label>
          <select id="ap-sort" value={sort} onChange={(e) => set({ sort: e.target.value === defaultSort ? null : e.target.value })} className={ctl}>
            {config.adminProductSorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={lowStock} onChange={(e) => set({ lowStock: e.target.checked ? 'true' : null })} /> Low stock only</label>
      </form>

      {list.isPending ? <PageLoader label="Loading products…" />
        : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        : list.data.content.length === 0 ? <EmptyState title="No products found" message="Change the filters or add a new product." />
        : (
          <>
            <div className="overflow-x-auto rounded-lg border border-line bg-paper-raised">
              <table className="w-full min-w-[820px] text-sm">
                <caption className="sr-only">Products and stock levels</caption>
                <thead className="border-b border-line text-left text-ink-faint">
                  <tr><th className="px-3 py-2 font-medium">Product</th><th className="px-3 py-2 text-right font-medium">Price</th><th className="px-3 py-2 text-right font-medium">On hand</th><th className="px-3 py-2 text-right font-medium">Reserved</th><th className="px-3 py-2 text-right font-medium">Available</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {list.data.content.map((p) => (
                    <tr key={p.id} className="border-b border-line last:border-0">
                      <td className="px-3 py-3"><div className="font-medium">{p.name}</div><div className="text-xs text-ink-faint">{p.sku} · {p.category}</div></td>
                      <td className="px-3 py-3 text-right">{formatMoney(p.price)}</td>
                      <td className="px-3 py-3 text-right">{p.onHandQuantity}</td>
                      <td className="px-3 py-3 text-right">{p.reservedQuantity}</td>
                      <td className="px-3 py-3 text-right font-medium">{p.availableQuantity}</td>
                      <td className="px-3 py-3">{p.active ? <AvailabilityBadge availability={p.availability} /> : <Badge>Inactive</Badge>}</td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Link to={`/admin/products/${p.id}/edit`} className={buttonClass('ghost', '!px-2 !py-1')} aria-label={`Edit ${p.name}`}>Edit</Link>
                          <Button variant="ghost" className="!px-2 !py-1" onClick={() => setDialog({ kind: 'adjust', product: p })} aria-label={`Adjust stock for ${p.name}`}>Adjust stock</Button>
                          <Button variant="ghost" className="!px-2 !py-1" onClick={() => setDialog({ kind: 'history', product: p })} aria-label={`Stock history for ${p.name}`}>History</Button>
                          <Button variant="ghost" className="!px-2 !py-1" onClick={() => setDialog({ kind: 'toggle', product: p })} aria-label={`${p.active ? 'Deactivate' : 'Activate'} ${p.name}`}>{p.active ? 'Deactivate' : 'Activate'}</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={list.data.page} totalPages={list.data.totalPages} totalElements={list.data.totalElements} disabled={list.isFetching}
              onChange={(p) => set({ page: p === 0 ? null : String(p) })} />
          </>
        )}

      {dialog?.kind === 'adjust' && <AdjustStockDialog product={dialog.product} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'history' && <HistoryDialog product={dialog.product} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'toggle' && <ToggleDialog product={dialog.product} onClose={() => setDialog(null)} />}
    </div>
  );
}

function AdjustStockDialog({ product, onClose }: { product: AdminProduct; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setError: setFieldError, formState: { errors } } = useForm<StockAdjustmentForm>({ resolver: zodResolver(stockAdjustmentSchema) });
  const m = useMutation({
    mutationFn: (v: StockAdjustmentForm) => adminApi.adjustStock(product.id, v.delta, v.reason),
    onSuccess: (p) => { void qc.invalidateQueries({ queryKey: ['admin'] }); toast.success(`${p.name}: on hand is now ${p.onHandQuantity}`); onClose(); },
    onError: (e) => {
      const err = normalizeError(e);
      if (err.code === 'STOCK_BELOW_RESERVED') setFieldError('delta', { message: `Can’t go below the ${product.reservedQuantity} unit(s) reserved by open orders.` });
      else setError(err.message);
    },
  });
  return (
    <Modal open title={`Adjust stock: ${product.name}`} onClose={onClose} busy={m.isPending}>
      <p className="mb-4 text-sm text-ink-soft">On hand {product.onHandQuantity} · reserved {product.reservedQuantity} · available {product.availableQuantity}</p>
      <form onSubmit={handleSubmit((v) => { setError(null); m.mutate(v); })} noValidate className="space-y-4">
        {error && <InlineError>{error}</InlineError>}
        <TextField label="Change (use a negative number to remove)" type="number" step={1} inputMode="numeric" error={errors.delta?.message} {...register('delta')} />
        <TextField label="Reason" error={errors.reason?.message} hint="Recorded in the audit trail." {...register('reason')} />
        <div className="flex justify-end gap-3"><Button variant="secondary" onClick={onClose} disabled={m.isPending}>Cancel</Button><Button type="submit" loading={m.isPending}>Save adjustment</Button></div>
      </form>
    </Modal>
  );
}

function HistoryDialog({ product, onClose }: { product: AdminProduct; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const q = useQuery({ queryKey: ['admin', 'movements', product.id, page], queryFn: () => adminApi.movements(product.id, page), placeholderData: keepPreviousData });
  return (
    <Modal open title={`Stock history: ${product.name}`} onClose={onClose}>
      {q.isPending ? <PageLoader /> : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        : q.data.content.length === 0 ? <p className="text-ink-soft">No stock movements yet.</p> : (
          <>
            <ul className="max-h-72 divide-y divide-line overflow-y-auto text-sm">
              {q.data.content.map((m) => (
                <li key={m.id} className="py-2">
                  <div className="flex justify-between"><span className="font-medium">{statusLabel(m.type)}</span><span>{m.type === 'ADJUSTMENT' && m.quantity > 0 ? '+' : ''}{m.quantity}</span></div>
                  <div className="text-xs text-ink-faint">{formatDateTime(m.createdAt)}{m.orderId ? ` · order #${m.orderId}` : ''}{m.reason ? ` · ${m.reason}` : ''}</div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-between">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</Button>
              <Button variant="secondary" disabled={q.data.last} onClick={() => setPage(page + 1)}>Older</Button>
            </div>
          </>
        )}
    </Modal>
  );
}

function ToggleDialog({ product, onClose }: { product: AdminProduct; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const activating = !product.active;
  const m = useMutation({
    mutationFn: () => adminApi.setProductActive(product.id, activating),
    onSuccess: (p) => { void qc.invalidateQueries({ queryKey: ['admin'] }); void qc.invalidateQueries({ queryKey: ['products'] }); toast.success(`${p.name} ${activating ? 'activated' : 'deactivated'}`); onClose(); },
    onError: (e) => { toast.error(normalizeError(e).message); onClose(); },
  });
  return (
    <ConfirmDialog open title={`${activating ? 'Activate' : 'Deactivate'} ${product.name}?`} destructive={!activating}
      confirmLabel={activating ? 'Activate' : 'Deactivate'} cancelLabel="Cancel" busy={m.isPending} onCancel={onClose} onConfirm={() => m.mutate()}
      message={activating ? 'The product will appear in the shop again.' : 'The product disappears from the shop and can’t be bought. Existing orders are not affected.'} />
  );
}
