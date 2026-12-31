import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { productsApi } from '../api/products';
import type { Product } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useConfig } from '../config/ConfigContext';
import { AvailabilityBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/States';
import { Pagination } from '../components/ui/Pagination';
import { ProductTile } from '../components/ui/ProductTile';
import { useToast } from '../components/ui/Toast';
import { useCartActions } from '../hooks/useCart';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { formatMoney } from '../utils/format';

const controlClass = 'rounded-md border border-line-strong bg-paper-raised px-3 py-2 text-sm';

export function CataloguePage() {
  const config = useConfig();
  const defaultSort = config.catalogueSorts[0]?.value ?? '';
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? defaultSort;
  const inStock = params.get('inStock') === 'true';
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);

  const [search, setSearch] = useState(q);
  const debounced = useDebouncedValue(search);
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => { if (debounced.trim() !== q) update({ q: debounced.trim() || null }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [debounced]);

  const categories = useQuery({ queryKey: ['categories'], queryFn: productsApi.categories, staleTime: 5 * 60_000 });
  const products = useQuery({
    queryKey: ['products', { q, category, sort, inStock, page, size: config.defaultPageSize }],
    queryFn: () => productsApi.list({ q, category, sort, inStock, page, size: config.defaultPageSize }),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <div className="mb-6">
        <h1>Shop</h1>
        <p className="mt-1 text-ink-soft">Everything is stocked and shipped from one warehouse. Availability is live.</p>
      </div>

      <form role="search" onSubmit={(e) => e.preventDefault()} className="mb-6 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <div>
          <label htmlFor="q" className="mb-1 block text-sm font-medium">Search products</label>
          <input id="q" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, SKU or description" className={`${controlClass} w-full`} />
        </div>
        <div>
          <label htmlFor="category" className="mb-1 block text-sm font-medium">Category</label>
          <select id="category" value={category} onChange={(e) => update({ category: e.target.value || null })} className={`${controlClass} w-full`}>
            <option value="">All categories</option>
            {(categories.data ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="sort" className="mb-1 block text-sm font-medium">Sort by</label>
          <select id="sort" value={sort} onChange={(e) => update({ sort: e.target.value === defaultSort ? null : e.target.value })} className={`${controlClass} w-full`}>
            {config.catalogueSorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={inStock} onChange={(e) => update({ inStock: e.target.checked ? 'true' : null })} /> In stock only
        </label>
      </form>

      {products.isPending ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="Loading products">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-64" />)}
        </div>
      ) : products.isError ? (
        <ErrorState error={products.error} onRetry={() => void products.refetch()} />
      ) : products.data.content.length === 0 ? (
        <EmptyState title="No products match your filters" message="Try a different search term or clear the filters."
          action={<Button variant="secondary" onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>Clear filters</Button>} />
      ) : (
        <>
          <ul className={`grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${products.isFetching ? 'opacity-70' : ''}`}>
            {products.data.content.map((p) => <li key={p.id}><ProductCard product={p} /></li>)}
          </ul>
          <Pagination page={products.data.page} totalPages={products.data.totalPages} totalElements={products.data.totalElements}
            disabled={products.isFetching} onChange={(p) => update({ page: p === 0 ? null : String(p) })} />
        </>
      )}
    </div>
  );
}

function ProductCard({ product: p }: { product: Product }) {
  const { status } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { add } = useCartActions();
  const purchasable = p.active && p.availableQuantity > 0;
  const busy = add.isPending && add.variables?.productId === p.id;

  const onAdd = () => {
    if (status !== 'authenticated') { navigate('/login', { state: { from: '/' } }); return; }
    add.mutate({ productId: p.id, quantity: 1 }, { onSuccess: () => toast.success(`${p.name} added to your cart`) });
  };

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-paper-raised">
      <Link to={`/products/${p.id}`} aria-label={`View ${p.name}`}>
        <ProductTile name={p.name} category={p.category} className="h-28" />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="text-xs text-ink-faint">{p.category}</div>
        <h2 className="text-base leading-snug"><Link to={`/products/${p.id}`} className="hover:text-brand">{p.name}</Link></h2>
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="text-lg font-semibold">{formatMoney(p.price)}</span>
          <AvailabilityBadge availability={p.availability} quantity={p.availableQuantity} />
        </div>
        <Button onClick={onAdd} disabled={!purchasable} loading={busy} aria-label={`Add ${p.name} to cart`}>
          {purchasable ? 'Add to cart' : p.active ? 'Out of stock' : 'Unavailable'}
        </Button>
      </div>
    </article>
  );
}
